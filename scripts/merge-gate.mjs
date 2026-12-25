#!/usr/bin/env node
// Read-only merge gate for the merge-pr skill. It reads GitHub through `gh`,
// fetches refs with git, and prints one verdict line per check. It never
// merges, pushes, comments or edits anything.
//
// Usage: node scripts/merge-gate.mjs <pr-number> --sha <audited-commit>
// Exit codes: 0 all pass, 1 a check failed, 2 usage or tool error,
// 3 needs the user's approval, 8 something is still running.
import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const EXIT = { PASS: 0, FAIL: 1, ASK: 3, WAIT: 8 };
const REQUIRED_CHECK = "ci-ok";
const LEDGER = /^docs\/pocket\/hotfix-loop\/[^/]+\.md$/;
const SCHEMA_SQL = /^server\/src\/db\/.+\.sql$/;
const MIGRATION_CODE = /^server\/src\/db\/migrate(?:Helpers)?\.ts$/;

// Statements that can lose or rewrite stored data. Reverting the PR does not
// bring that data back. Deliberately strict: DROP asks unless it targets
// something that holds no data, and a match inside a trigger body also asks.
const DESTRUCTIVE = [
	/(?<!\bON COMMIT )\bDROP (?!(?:CONSTRAINT|DEFAULT|NOT NULL|EXPRESSION|IDENTITY|TRIGGER|INDEX|FUNCTION|PROCEDURE|VIEW|POLICY|RULE)\b)/i,
	/\bTRUNCATE\b/i,
	/\bDELETE FROM\b/i,
	/\bTHEN DELETE\b/i,
	/\bUPDATE SET\b/i,
	/\bUPDATE (?:ONLY )?[\w."]+ (?:\* )?(?:(?:AS )?[\w"]+ )?SET\b/i,
	/\bALTER (?:COLUMN )?[\w"]+ (?:SET DATA )?TYPE\b/i,
	/\bRENAME\b/i,
];

// Splits SQL into whole top-level statements, without comments and with
// whitespace collapsed. Quoted strings and dollar-quoted bodies stay intact.
export function splitStatements(sql) {
	const token =
		/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|\$(?:[A-Za-z_]\w*)?\$|;/g;
	const statements = [];
	let current = "";
	let from = 0;
	let body = null;
	for (const match of sql.matchAll(token)) {
		const [text] = match;
		current += sql.slice(from, match.index);
		from = match.index + text.length;
		if (text.startsWith("--") || text.startsWith("/*")) current += " ";
		else if (text === ";" && body === null) {
			statements.push(current);
			current = "";
		} else {
			current += text;
			if (text.startsWith("$") && (body === null || body === text))
				body = body === null ? text : null;
		}
	}
	statements.push(current + sql.slice(from));
	return statements.map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
}

// Compares whole statements, so a changed WHERE clause on an old DELETE counts.
export function findDestructive(before, after) {
	const known = new Set(splitStatements(before));
	return splitStatements(after)
		.filter((statement) => !known.has(statement))
		.flatMap((statement) => {
			const hit = DESTRUCTIVE.map((p) => p.exec(statement)).find(Boolean);
			return hit ? [statement.slice(hit.index, hit.index + 80)] : [];
		});
}

function checkRuns(checks) {
	const named = (bucket) =>
		checks.filter((c) => c.bucket === bucket).map((c) => c.name);
	const broken = [...named("fail"), ...named("cancel")];
	if (broken.length > 0) return ["FAIL", `failed: ${broken.join(", ")}`];
	const pending = named("pending");
	if (pending.length > 0) return ["WAIT", `running: ${pending.join(", ")}`];
	const required = checks.find(
		(c) => c.name === REQUIRED_CHECK && c.workflow === "CI",
	);
	if (required?.bucket !== "pass")
		return ["FAIL", `${REQUIRED_CHECK} did not report success`];
	return ["PASS", `${REQUIRED_CHECK} and every other check are green`];
}

function checkMain(runs) {
	// The API returns the latest run per check suite; any failure counts.
	const isBad = (run) =>
		run.status === "completed" && run.conclusion !== "success";
	if (runs.some(isBad))
		return ["FAIL", `main is red (${runs.find(isBad).conclusion})`];
	if (runs.length === 0 || runs.some((run) => run.status !== "completed"))
		return ["WAIT", "CI on main has not finished"];
	return ["PASS", "main is green"];
}

function checkHead({ auditedIsAncestor, sinceAudit }) {
	if (!auditedIsAncestor)
		return ["FAIL", "the audited commit is not in the PR branch"];
	const code = sinceAudit.filter((path) => !LEDGER.test(path));
	if (code.length > 0)
		return ["FAIL", `changed after the audit: ${code.slice(0, 5).join(", ")}`];
	return ["PASS", "nothing but the ledger changed since the audit"];
}

function checkFresh({ containsMain, mainOnlyFiles }) {
	if (containsMain) return ["PASS", "branch contains origin/main"];
	if (mainOnlyFiles.every((path) => path.endsWith(".md")))
		return ["PASS", "main is ahead by *.md files only"];
	return ["FAIL", "behind origin/main: merge it in and redo the close-out"];
}

function checkSchema(files) {
	if (files.length === 0) return ["PASS", "no schema change"];
	const hits = files.flatMap(({ path, before, after }) =>
		MIGRATION_CODE.test(path)
			? [`${path} changed`]
			: findDestructive(before, after),
	);
	if (hits.length > 0)
		return ["ASK", `can lose or rewrite data: ${hits.join(" | ")}`];
	return ["PASS", "additive only; run make db-migrate after pulling"];
}

export function evaluate(facts) {
	const { pr } = facts;
	const when = (ok, good, bad) => (ok ? ["PASS", good] : ["FAIL", bad]);
	const results = {
		state: when(
			pr.state === "OPEN" && !pr.isDraft && pr.baseRefName === "main",
			"open, ready, targets main",
			`state=${pr.state} draft=${pr.isDraft} base=${pr.baseRefName}`,
		),
		origin: when(!pr.isCrossRepository, "same repository", "comes from a fork"),
		conflict:
			pr.mergeable === "UNKNOWN"
				? ["WAIT", "GitHub is still computing mergeability"]
				: when(pr.mergeable === "MERGEABLE", "no conflict", pr.mergeable),
		head: checkHead(facts),
		evidence: when(
			pr.body.includes(facts.audited.slice(0, 7)),
			"PR body cites the audited commit",
			`PR body does not cite ${facts.audited.slice(0, 7)}`,
		),
		fresh: checkFresh(facts),
		checks: checkRuns(facts.checks),
		main: checkMain(facts.mainRuns),
		review: when(
			pr.reviewDecision !== "CHANGES_REQUESTED" && facts.openThreads === 0,
			"no open review thread",
			`${facts.openThreads} open thread(s), decision=${pr.reviewDecision || "none"}`,
		),
		schema: checkSchema(facts.schemaFiles),
	};
	const statuses = Object.values(results).map(([status]) => status);
	const verdict =
		["FAIL", "ASK", "WAIT"].find((s) => statuses.includes(s)) ?? "PASS";
	return { results, verdict, exitCode: EXIT[verdict] };
}

export function parseArgs(argv) {
	const [number, flag, sha] = argv;
	const valid =
		argv.length === 3 &&
		/^[1-9]\d*$/.test(number) &&
		flag === "--sha" &&
		/^[0-9a-f]{7,40}$/.test(sha);
	return valid ? { number, sha } : null;
}

async function run(command, args) {
	const { stdout } = await exec(command, args, { maxBuffer: 64 * 1024 * 1024 });
	return stdout.trim();
}
const git = (...args) => run("git", args);
const ghJson = async (...args) => JSON.parse(await run("gh", args));

async function isAncestor(ancestor, commit) {
	try {
		await git("merge-base", "--is-ancestor", ancestor, commit);
		return true;
	} catch (error) {
		if (error.code === 1) return false;
		throw error;
	}
}

async function readChecks(number) {
	const args = ["pr", "checks", number, "--json", "name,bucket,workflow"];
	try {
		return await ghJson(...args);
	} catch (error) {
		// gh exits non-zero for failed or pending checks but still prints JSON.
		if (error.stdout?.trim().startsWith("[")) return JSON.parse(error.stdout);
		if (/no checks reported/.test(error.stderr ?? "")) return [];
		throw error;
	}
}

async function readOpenThreads(repo, number) {
	const [owner, name] = repo.split("/");
	const query = `query($owner:String!,$name:String!,$number:Int!){
		repository(owner:$owner,name:$name){pullRequest(number:$number){
			reviewThreads(first:100){totalCount nodes{isResolved}}}}}`;
	const data = await ghJson(
		...["api", "graphql", "-f", `query=${query}`, "-f", `owner=${owner}`],
		...["-f", `name=${name}`, "-F", `number=${number}`],
	);
	const threads = data.data.repository.pullRequest.reviewThreads;
	const resolved = threads.nodes.filter((node) => node.isResolved).length;
	return threads.totalCount - resolved; // Unread pages count as open.
}

async function changedFiles(...range) {
	const flags = ["--name-only", "--no-renames", "--no-relative"];
	const text = await git("diff", ...flags, ...range);
	return text === "" ? [] : text.split("\n");
}

async function readSchemaFiles(base, head) {
	const paths = await changedFiles(`${base}...${head}`);
	const show = async (commit, path) =>
		(await git("ls-tree", "--full-tree", commit, "--", path)) === ""
			? ""
			: git("show", `${commit}:${path}`);
	return Promise.all(
		paths
			.filter((path) => SCHEMA_SQL.test(path) || MIGRATION_CODE.test(path))
			.map(async (path) => ({
				path,
				before: await show(base, path),
				after: await show(head, path),
			})),
	);
}

async function collect({ number, sha }) {
	const fields =
		"number,url,state,isDraft,baseRefName,headRefOid,mergeable,isCrossRepository,reviewDecision,body,closingIssuesReferences";
	const [pr] = await Promise.all([
		ghJson("pr", "view", number, "--json", fields),
		git("fetch", "--quiet", "origin", "main", `refs/pull/${number}/head`),
	]);
	const repo = new URL(pr.url).pathname.split("/").slice(1, 3).join("/");
	const head = pr.headRefOid;
	const [audited, main] = await Promise.all([
		git("rev-parse", "--verify", `${sha}^{commit}`),
		git("rev-parse", "origin/main"),
	]);
	const [
		checks,
		openThreads,
		mainChecks,
		auditedIsAncestor,
		sinceAudit,
		containsMain,
		mainOnlyFiles,
		schemaFiles,
	] = await Promise.all([
		readChecks(number),
		readOpenThreads(repo, number),
		ghJson(
			"api",
			`repos/${repo}/commits/${main}/check-runs?check_name=${REQUIRED_CHECK}`,
		),
		isAncestor(audited, head),
		changedFiles(audited, head),
		isAncestor(main, head),
		changedFiles(`${head}...${main}`),
		readSchemaFiles(main, head),
	]);
	return {
		pr,
		audited,
		checks,
		openThreads,
		mainRuns: mainChecks.check_runs,
		auditedIsAncestor,
		sinceAudit,
		containsMain,
		mainOnlyFiles,
		schemaFiles,
	};
}

async function main() {
	const args = parseArgs(process.argv.slice(2));
	if (!args) {
		console.error("Usage: merge-gate.mjs <pr-number> --sha <audited-commit>");
		return 2;
	}
	const facts = await collect(args);
	const { results, verdict, exitCode } = evaluate(facts);
	for (const [name, [status, detail]] of Object.entries(results))
		console.log(`${status}  ${name.padEnd(9)} ${detail}`);
	const closes = facts.pr.closingIssuesReferences.map((i) => `#${i.number}`);
	console.log(`INFO  closes    ${closes.join(", ") || "no issue"}`);
	console.log(`INFO  head      ${facts.pr.headRefOid}`);
	console.log(`VERDICT: ${verdict}`);
	return exitCode;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	try {
		process.exitCode = await main();
	} catch (error) {
		console.error(`merge-gate error: ${error.stderr?.trim() || error.message}`);
		process.exitCode = 2;
	}
}
