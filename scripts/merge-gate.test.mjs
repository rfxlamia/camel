import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { evaluate, findDestructive, parseArgs } from "./merge-gate.mjs";

const AUDITED = "a".repeat(40);
const ciOk = { name: "ci-ok", workflow: "CI", bucket: "pass" };

function facts({ pr = {}, ...rest } = {}) {
	return {
		pr: {
			state: "OPEN",
			isDraft: false,
			baseRefName: "main",
			mergeable: "MERGEABLE",
			isCrossRepository: false,
			reviewDecision: "",
			body: `make test-gate on ${AUDITED.slice(0, 7)}`,
			...pr,
		},
		audited: AUDITED,
		checks: [ciOk, { name: "CodeRabbit", workflow: "", bucket: "skipping" }],
		openThreads: 0,
		mainRuns: [{ status: "completed", conclusion: "success" }],
		auditedIsAncestor: true,
		sinceAudit: [],
		containsMain: true,
		mainOnlyFiles: [],
		schemaFiles: [],
		...rest,
	};
}

test("passes a clean pull request", () => {
	const { verdict, exitCode } = evaluate(facts());
	assert.equal(verdict, "PASS");
	assert.equal(exitCode, 0);
});

const sql = (after, before = "") => ({
	path: "server/src/db/schema.sql",
	before,
	after,
});
const check = (bucket, name = "screenshots (UI)") => ({
	name,
	workflow: "UI screenshots",
	bucket,
});
const cases = [
	["merged", { pr: { state: "MERGED" } }, "state", "FAIL"],
	["draft", { pr: { isDraft: true } }, "state", "FAIL"],
	["stacked base", { pr: { baseRefName: "feat/x" } }, "state", "FAIL"],
	["fork", { pr: { isCrossRepository: true } }, "origin", "FAIL"],
	["conflict", { pr: { mergeable: "CONFLICTING" } }, "conflict", "FAIL"],
	["unknown merge", { pr: { mergeable: "UNKNOWN" } }, "conflict", "WAIT"],
	["rewritten branch", { auditedIsAncestor: false }, "head", "FAIL"],
	["code after audit", { sinceAudit: ["server/src/a.ts"] }, "head", "FAIL"],
	["stale evidence", { pr: { body: "on bbbbbbb" } }, "evidence", "FAIL"],
	[
		"behind main",
		{ containsMain: false, mainOnlyFiles: ["AGENTS.md", "client/a.ts"] },
		"fresh",
		"FAIL",
	],
	[
		"failed advisory check",
		{ checks: [ciOk, check("fail")] },
		"checks",
		"FAIL",
	],
	[
		"ci-ok from another workflow",
		{ checks: [{ ...ciOk, workflow: "Other" }] },
		"checks",
		"FAIL",
	],
	["cancelled check", { checks: [ciOk, check("cancel")] }, "checks", "FAIL"],
	["pending check", { checks: [ciOk, check("pending")] }, "checks", "WAIT"],
	["no checks", { checks: [] }, "checks", "FAIL"],
	["renamed ci-ok", { checks: [check("pass", "ci")] }, "checks", "FAIL"],
	[
		"skipped ci-ok",
		{ checks: [{ ...ciOk, bucket: "skipping" }] },
		"checks",
		"FAIL",
	],
	[
		"red main",
		{ mainRuns: [{ status: "completed", conclusion: "failure" }] },
		"main",
		"FAIL",
	],
	[
		"running main",
		{ mainRuns: [{ status: "in_progress", conclusion: null }] },
		"main",
		"WAIT",
	],
	["unreported main", { mainRuns: [] }, "main", "WAIT"],
	["open thread", { openThreads: 1 }, "review", "FAIL"],
	[
		"changes requested",
		{ pr: { reviewDecision: "CHANGES_REQUESTED" } },
		"review",
		"FAIL",
	],
	[
		"dropped column",
		{ schemaFiles: [sql("ALTER TABLE cards DROP COLUMN x;")] },
		"schema",
		"ASK",
	],
];
cases.push([
	"changed migration code",
	{ schemaFiles: [{ ...sql("x"), path: "server/src/db/migrate.ts" }] },
	"schema",
	"ASK",
]);
for (const [name, change, gate, status] of cases) {
	test(`${name}: ${gate} is ${status}`, () => {
		const { results, verdict } = evaluate(facts(change));
		assert.equal(results[gate][0], status);
		assert.equal(verdict, status);
		const others = Object.entries(results).filter(([key]) => key !== gate);
		assert.ok(others.every(([, [other]]) => other === "PASS"));
	});
}

test("allows ledger commits after the audit and *.md commits on main", () => {
	const { verdict } = evaluate(
		facts({
			sinceAudit: ["docs/pocket/hotfix-loop/2026-12-25-issue-1-x.md"],
			containsMain: false,
			mainOnlyFiles: ["docs/pocket/adr/x.md"],
		}),
	);
	assert.equal(verdict, "PASS");
});

test("a failure outranks an approval, which outranks a wait", () => {
	const ask = { schemaFiles: [sql("DROP TABLE x;")] };
	const wait = { checks: [ciOk, check("pending")] };
	assert.equal(evaluate(facts({ ...ask, ...wait })).exitCode, 3);
	assert.equal(evaluate(facts({ ...ask, openThreads: 1 })).exitCode, 1);
	assert.equal(evaluate(facts(wait)).exitCode, 8);
});

test("finds statements that lose or rewrite data", () => {
	for (const statement of [
		"DROP TABLE IF EXISTS x;",
		"DROP /* gone */ TABLE x;",
		"ALTER TABLE x DROP a;",
		"ALTER TABLE x DROP IF EXISTS a;",
		"DROP MATERIALIZED VIEW x;",
		"TRUNCATE x;",
		"SELECT '--'; DELETE FROM x WHERE y;",
		"UPDATE cards\n  SET a = 1;",
		"UPDATE tracker_sprints AS s SET a = 1;",
		"INSERT INTO x VALUES (1) ON CONFLICT (id) DO UPDATE SET a = 1;",
		"MERGE INTO x USING y ON x.a = y.a WHEN MATCHED THEN DELETE;",
		"ALTER TABLE x ALTER COLUMN a TYPE bigint;",
		"ALTER TABLE x ALTER a SET DATA TYPE text;",
		"ALTER TABLE x RENAME a TO b;",
		"DO $$ BEGIN EXECUTE 'DROP TABLE x'; END $$;",
	])
		assert.equal(findDestructive("", statement).length, 1, statement);
});

test("notices an old data statement whose reach changed", () => {
	const narrow = "DELETE FROM x\n  WHERE id = 1;\nSELECT 1;";
	assert.equal(findDestructive(narrow, "DELETE FROM x;\nSELECT 1;").length, 1);
	assert.equal(findDestructive("DELETE FROM x;", narrow).length, 1);
	const guarded = (when) => `DO $$ BEGIN IF ${when} THEN
		PERFORM 1; DELETE FROM x; END IF; END $$;`;
	assert.equal(findDestructive(guarded("a"), guarded("true")).length, 1);
});

test("ignores additive SQL, comments, and old or removed statements", () => {
	for (const statement of [
		"ALTER TABLE x ADD COLUMN IF NOT EXISTS a int;",
		"DROP TRIGGER IF EXISTS t ON cards;",
		"DROP INDEX IF EXISTS i;",
		"ALTER TABLE x DROP CONSTRAINT IF EXISTS c;",
		"ALTER TABLE x ALTER COLUMN a DROP NOT NULL;",
		"CREATE TEMP TABLE t ON COMMIT DROP AS SELECT 1;",
		"CREATE TRIGGER t BEFORE UPDATE OF a OR DELETE ON cards EXECUTE FUNCTION f();",
		"CREATE TABLE y (a int REFERENCES x ON DELETE CASCADE);",
		"-- DROP TABLE x;",
		"/* DROP TABLE x; */ SELECT 1;",
	])
		assert.deepEqual(findDestructive("", statement), [], statement);
	const old = "DELETE FROM x WHERE a;";
	assert.deepEqual(findDestructive(old, `-- why\n${old}\nSELECT 1;`), []);
	assert.deepEqual(findDestructive(`${old} SELECT 1;`, "SELECT 1;"), []);
});

// End to end: a real git remote with a pull ref, and a `gh` stub on PATH.
function withPullRequest(run) {
	const root = mkdtempSync(join(tmpdir(), "merge-gate-"));
	const work = join(root, "work");
	const env = {
		...process.env,
		PATH: `${root}${delimiter}${process.env.PATH}`,
		GIT_CONFIG_GLOBAL: "/dev/null",
	};
	const git = (...args) =>
		execFileSync("git", args, { cwd: work, env, encoding: "utf8" }).trim();
	const commit = (files) => {
		for (const [path, text] of Object.entries(files)) {
			mkdirSync(dirname(join(work, path)), { recursive: true });
			writeFileSync(join(work, path), text);
		}
		git("add", "-A");
		git("commit", "-qm", "change");
		return git("rev-parse", "HEAD");
	};
	const gate = (audited, cwd = work) => {
		git("push", "-qf", "origin", "main", "pr:refs/pull/7/head");
		const head = git("rev-parse", "pr");
		const pr = {
			...facts().pr,
			url: "https://github.com/o/r/pull/7",
			headRefOid: head,
			body: audited,
			closingIssuesReferences: [{ number: 3 }],
		};
		const threads = { totalCount: 0, nodes: [] };
		const pullRequest = { reviewThreads: threads };
		const runs = { check_runs: facts().mainRuns };
		const answers = {
			"pr view 7": pr,
			"pr checks 7": facts().checks,
			"api graphql -f": { data: { repository: { pullRequest } } },
			[`api repos/o/r/commits/${git("rev-parse", "main")}/check-runs?check_name=ci-ok`]:
				runs,
		};
		const stub = `#!${process.execPath}
const key = process.argv.slice(2, 5).join(" ");
const answer = ${JSON.stringify(answers)}[key];
if (!answer) { console.error("unexpected gh call: " + key); process.exit(4); }
console.log(JSON.stringify(answer));`;
		writeFileSync(join(root, "gh"), stub, { mode: 0o755 });
		const script = fileURLToPath(new URL("merge-gate.mjs", import.meta.url));
		const args = [script, "7", "--sha", audited];
		return spawnSync(process.execPath, args, { cwd, env, encoding: "utf8" });
	};
	try {
		mkdirSync(work);
		execFileSync("git", ["init", "-q", "--bare", join(root, "origin.git")]);
		git("init", "-q", "-b", "main");
		git("config", "user.name", "Gate Test");
		git("config", "user.email", "gate@example.invalid");
		git("remote", "add", "origin", join(root, "origin.git"));
		commit({ "server/src/db/schema.sql": "DELETE FROM x WHERE a;\n" });
		git("checkout", "-qb", "pr");
		run({ git, commit, gate, work });
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

test("end to end: a clean pull request exits 0, ledger commits included", () => {
	withPullRequest(({ commit, gate }) => {
		const audited = commit({ "server/src/a.ts": "a" });
		commit({ "docs/pocket/hotfix-loop/2026-12-25-issue-3-x.md": "done" });
		const result = gate(audited);
		assert.equal(result.status, 0, result.stdout + result.stderr);
		assert.match(result.stdout, /closes +#3/);
	});
});

test("end to end: code after the audit and new code on main both fail", () => {
	withPullRequest(({ git, commit, gate }) => {
		const audited = commit({ "server/src/a.ts": "a" });
		commit({ "server/src/a.ts": "b" });
		git("checkout", "-q", "main");
		commit({ "server/src/late.ts": "c" });
		const result = gate(audited);
		assert.equal(result.status, 1, result.stdout + result.stderr);
		assert.match(result.stdout, /FAIL {2}head .*server\/src\/a\.ts/);
		assert.match(result.stdout, /FAIL {2}fresh/);
	});
});

test("end to end: a widened data statement asks, from any folder", () => {
	withPullRequest(({ commit, gate, work }) => {
		const audited = commit({ "server/src/db/schema.sql": "DELETE FROM x;\n" });
		const result = gate(audited, join(work, "server"));
		assert.equal(result.status, 3, result.stdout + result.stderr);
		assert.match(result.stdout, /ASK {2}schema .*DELETE FROM x/);
	});
});

test("rejects malformed arguments before calling gh or git", () => {
	assert.deepEqual(parseArgs(["12", "--sha", "abcdef1"]), {
		number: "12",
		sha: "abcdef1",
	});
	for (const argv of [
		[],
		["12"],
		["x", "--sha", "abcdef1"],
		["12", "--sha", "--all"],
		["12", "--sha", "abc"],
	])
		assert.equal(parseArgs(argv), null);
	const script = fileURLToPath(new URL("merge-gate.mjs", import.meta.url));
	const result = spawnSync(process.execPath, [script, "12"]);
	assert.equal(result.status, 2);
});
