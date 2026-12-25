import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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
		schemaDiff: "",
		...rest,
	};
}

test("passes a clean pull request", () => {
	const { verdict, exitCode } = evaluate(facts());
	assert.equal(verdict, "PASS");
	assert.equal(exitCode, 0);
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
		{ schemaDiff: "+ALTER TABLE cards DROP COLUMN x;" },
		"schema",
		"ASK",
	],
];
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
	const ask = { schemaDiff: "+DROP TABLE x;" };
	const wait = { checks: [ciOk, check("pending")] };
	assert.equal(evaluate(facts({ ...ask, ...wait })).exitCode, 3);
	assert.equal(evaluate(facts({ ...ask, openThreads: 1 })).exitCode, 1);
	assert.equal(evaluate(facts(wait)).exitCode, 8);
});

test("finds statements that lose or rewrite data, across lines", () => {
	for (const sql of [
		"+DROP TABLE IF EXISTS x;",
		"+TRUNCATE x;",
		"+DELETE FROM x WHERE y;",
		"+UPDATE cards\n+  SET a = 1;",
		"+UPDATE tracker_sprints AS s SET a = 1;",
		"+ALTER COLUMN a TYPE bigint;",
		"+ALTER TABLE x ALTER a SET DATA TYPE text;",
		"+ALTER TABLE x RENAME COLUMN a TO b;",
	])
		assert.equal(findDestructive(sql).length, 1, sql);
});

test("ignores additive SQL, comments, removed lines and trigger clauses", () => {
	for (const sql of [
		"+ALTER TABLE x ADD COLUMN IF NOT EXISTS a int;",
		"+DROP TRIGGER IF EXISTS t ON cards;",
		"+ALTER TABLE x DROP CONSTRAINT IF EXISTS c;",
		"+  BEFORE UPDATE OF a OR DELETE ON cards",
		"+ON CONFLICT (id) DO UPDATE SET a = 1;",
		"+  a int REFERENCES x ON DELETE CASCADE,",
		"+-- DROP TABLE x",
		"-DROP TABLE x;",
		"+++ b/server/src/db/schema.sql",
	])
		assert.deepEqual(findDestructive(sql), [], sql);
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
