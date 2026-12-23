import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./bench/args.mjs";
import {
	childEnv,
	dirtyOutsideDocs,
	envRefusals,
	isLinkedWorktree,
} from "./bench/env.mjs";
import { logTail, stepLogName } from "./bench/logs.mjs";
import { parseBsdTime, parseGnuTime, redact } from "./bench/parse.mjs";
import { renderReport } from "./bench/report.mjs";
import {
	abortAll,
	platformTiming,
	runExitCode,
	runStep,
} from "./bench/run.mjs";
import {
	DEFAULT_SCENARIOS,
	resolveColdTargets,
	SCENARIOS,
} from "./bench/scenarios.mjs";
import { formatStat, summarize, summarizeScenario } from "./bench/stats.mjs";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

function withTempDir(run) {
	const dir = realpathSync(mkdtempSync(join(tmpdir(), "bench-test-")));
	try {
		return run(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

const git = (cwd, ...args) =>
	execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();

function initRepo(dir) {
	git(dir, "init", "-q", "-b", "main");
	git(dir, "config", "user.email", "bench@example.invalid");
	git(dir, "config", "user.name", "bench");
	writeFileSync(join(dir, "a.txt"), "a");
	git(dir, "add", ".");
	git(dir, "commit", "-q", "-m", "init");
}

// ---- parse ------------------------------------------------------------------

const BSD_TIME = `        1.25 real         0.80 user         0.15 sys
           123456789  maximum resident set size
                   0  average shared memory size
                1234  page reclaims
`;

test("parseBsdTime reads real/user/sys and max RSS in bytes", () => {
	assert.deepEqual(parseBsdTime(BSD_TIME), {
		real: 1.25,
		user: 0.8,
		sys: 0.15,
		maxRssBytes: 123456789,
		abnormal: false,
	});
});

test("parseBsdTime flags abnormal termination and tolerates missing fields", () => {
	const parsed = parseBsdTime(
		"command terminated abnormally\n        0.01 real         0.00 user         0.00 sys\n",
	);
	assert.equal(parsed.abnormal, true);
	assert.equal(parsed.maxRssBytes, null);
	assert.deepEqual(parseBsdTime(""), {
		real: null,
		user: null,
		sys: null,
		maxRssBytes: null,
		abnormal: false,
	});
});

test("parseGnuTime reads real/user/sys and converts max RSS from KiB", () => {
	assert.deepEqual(
		parseGnuTime("1.25 real 0.80 user 0.15 sys 120563 maxrss_kib\n"),
		{
			real: 1.25,
			user: 0.8,
			sys: 0.15,
			maxRssBytes: 120563 * 1024,
			abnormal: false,
		},
	);
	const exited = parseGnuTime(
		"Command exited with non-zero status 2\n0.01 real 0.00 user 0.00 sys 4000 maxrss_kib\n",
	);
	assert.equal(exited.abnormal, false);
	assert.equal(exited.maxRssBytes, 4000 * 1024);
	const signalled = parseGnuTime(
		"Command terminated by signal 9\n0.01 real 0.00 user 0.00 sys 4000 maxrss_kib\n",
	);
	assert.equal(signalled.abnormal, true);
	assert.deepEqual(parseGnuTime(""), {
		real: null,
		user: null,
		sys: null,
		maxRssBytes: null,
		abnormal: false,
	});
});

test("platformTiming picks BSD time on macOS and GNU time on Linux", () => {
	const mac = platformTiming("/tmp/t", "darwin");
	assert.deepEqual(mac.wrap(["make", "x"]), [
		"/usr/bin/time",
		"-l",
		"-o",
		"/tmp/t",
		"make",
		"x",
	]);
	assert.equal(mac.parse, parseBsdTime);
	const linux = platformTiming("/tmp/t", "linux");
	assert.deepEqual(linux.wrap(["make", "x"]), [
		"/usr/bin/time",
		"-f",
		"%e real %U user %S sys %M maxrss_kib",
		"-o",
		"/tmp/t",
		"make",
		"x",
	]);
	assert.equal(linux.parse, parseGnuTime);
	assert.throws(() => platformTiming("/tmp/t", "win32"), /win32/);
});

test("redact removes home, username and hostname", () => {
	const out = redact("/Users/alice/x on alice-mbp by alice", {
		home: "/Users/alice",
		user: "alice",
		host: "alice-mbp",
	});
	assert.equal(out, "~/x on <host> by <user>");
});

// ---- stats ------------------------------------------------------------------

test("summarize handles odd, even, single and empty inputs", () => {
	assert.deepEqual(summarize([3, 1, 2]), { n: 3, median: 2, min: 1, max: 3 });
	assert.deepEqual(summarize([4, 1, 2, 3]), {
		n: 4,
		median: 2.5,
		min: 1,
		max: 4,
	});
	assert.deepEqual(summarize([7]), { n: 1, median: 7, min: 7, max: 7 });
	assert.deepEqual(summarize([]), {
		n: 0,
		median: null,
		min: null,
		max: null,
	});
	assert.equal(
		formatStat(summarize([]), (v) => v.toFixed(1)),
		"n/a",
	);
	assert.equal(
		formatStat(summarize([1, 3]), (v) => v.toFixed(1)),
		"2.0 (1.0–3.0)",
	);
});

test("summarizeScenario excludes failed trials and separates quiet trials", () => {
	const trials = [
		{
			status: "ok",
			noisy: false,
			wallMs: 100,
			userS: 1,
			sysS: 0.1,
			maxRssBytes: 10,
			treeRssBytes: 20,
		},
		{
			status: "ok",
			noisy: true,
			wallMs: 300,
			userS: 3,
			sysS: 0.3,
			maxRssBytes: 30,
			treeRssBytes: 40,
		},
		{
			status: "failed",
			noisy: false,
			wallMs: 1,
			userS: 0,
			sysS: 0,
			maxRssBytes: 1,
			treeRssBytes: 1,
		},
	];
	const s = summarizeScenario(trials);
	assert.equal(s.failed, 1);
	assert.equal(s.all.wallMs.n, 2);
	assert.equal(s.all.wallMs.median, 200);
	assert.equal(s.quiet.wallMs.n, 1);
	assert.equal(s.quiet.wallMs.median, 100);
	const allFailed = summarizeScenario([trials[2]]);
	assert.equal(allFailed.all.wallMs.n, 0);
	assert.equal(allFailed.failed, 1);
});

// ---- args -------------------------------------------------------------------

test("parseArgs accepts defaults and rejects bad input with exit 2", () => {
	const ok = parseArgs([
		"--scenarios",
		"prepush,build:server-tsc",
		"--mode",
		"cold",
	]);
	assert.equal(ok.exitCode, undefined);
	assert.deepEqual(ok.scenarios, ["prepush", "build:server-tsc"]);
	assert.equal(ok.trials, 3);
	assert.equal(ok.mode, "cold");

	const cases = [
		["--scenarios", "nope"],
		["--trials", "0"],
		["--trials", "2.5"],
		["--mode", "bogus"],
		["--peers", "dx-perf-b"],
		["--scenarios", "lint", "--mode", "cold"],
		["--noisy-load", "-1"],
	];
	for (const argv of cases) {
		const res = parseArgs(argv);
		assert.equal(res.exitCode, 2, argv.join(" "));
		assert.ok(res.errors.length > 0);
	}
});

test("parseArgs marks short or smoke runs as not a baseline", () => {
	assert.equal(parseArgs(["--trials", "1"]).baseline, false);
	assert.equal(parseArgs(["--smoke"]).baseline, false);
	assert.equal(parseArgs([]).baseline, true);
});

// ---- env --------------------------------------------------------------------

test("dirtyOutsideDocs ignores docs/ and reports everything else", () => {
	const lines = [
		" M docs/pocket/hotfix-loop/x.md",
		"?? docs/perf/new.md",
		" M Makefile",
		"?? scripts/new.mjs",
		'R  "docs/a b.md" -> scripts/c.mjs',
	];
	assert.deepEqual(dirtyOutsideDocs(lines), [
		"Makefile",
		"scripts/new.mjs",
		"scripts/c.mjs",
	]);
});

test("envRefusals reports node/npm mismatch, dirty tree and non-worktree", () => {
	const base = {
		nvmrcMajor: 22,
		nodeMajor: 22,
		npmOk: true,
		dirty: [],
		linkedWorktree: true,
		smoke: false,
	};
	assert.deepEqual(envRefusals(base), []);
	assert.equal(envRefusals({ ...base, nodeMajor: 26 }).length, 1);
	assert.equal(envRefusals({ ...base, npmOk: false }).length, 1);
	assert.equal(envRefusals({ ...base, dirty: ["Makefile"] }).length, 1);
	assert.deepEqual(
		envRefusals({ ...base, dirty: ["Makefile"], smoke: true }),
		[],
	);
	assert.equal(envRefusals({ ...base, linkedWorktree: false }).length, 1);
});

test("isLinkedWorktree distinguishes a main checkout from a linked worktree", () => {
	withTempDir((dir) => {
		const main = join(dir, "main");
		mkdirSync(main);
		initRepo(main);
		assert.equal(isLinkedWorktree(main), false);
		const linked = join(dir, "linked");
		git(main, "worktree", "add", "-q", linked);
		assert.equal(isLinkedWorktree(linked), true);
	});
});

test("childEnv strips database, integration and port variables", () => {
	const env = childEnv({
		PATH: "/bin",
		DATABASE_URL: "postgres://x",
		RUN_INTEGRATION: "1",
		RUN_LLM_IT: "1",
		PORT: "3051",
		VITE_PORT: "5223",
		WT_API_PORT: "3051",
		HOME: "/h",
	});
	assert.deepEqual(env, { PATH: "/bin", HOME: "/h" });
});

// ---- scenarios --------------------------------------------------------------

test("scenario argv stays faithful to package scripts and the pre-push hook", () => {
	const rootPkg = JSON.parse(
		readFileSync(join(repoRoot, "package.json"), "utf8"),
	);
	const clientPkg = JSON.parse(
		readFileSync(join(repoRoot, "client/package.json"), "utf8"),
	);
	const serverPkg = JSON.parse(
		readFileSync(join(repoRoot, "server/package.json"), "utf8"),
	);
	assert.equal(
		rootPkg.scripts.build,
		"npm run build --workspace=server && npm run build --workspace=client",
	);
	assert.deepEqual(
		SCENARIOS.prepush.steps.map((step) => step.label),
		["lint", "build"],
	);
	assert.equal(
		rootPkg.scripts.typecheck,
		"npm run typecheck --workspace=server && npm run typecheck --workspace=client",
	);
	assert.equal(
		serverPkg.scripts.typecheck,
		"tsc --noEmit --incremental --tsBuildInfoFile typecheck.tsbuildinfo",
	);
	// Client checks browser app code and tests as two programs (#307).
	assert.equal(
		clientPkg.scripts.typecheck,
		"tsc -p tsconfig.app.json --noEmit --incremental --tsBuildInfoFile typecheck.tsbuildinfo && tsc -p tsconfig.test.json --noEmit --incremental --tsBuildInfoFile typecheck.test.tsbuildinfo",
	);
	assert.equal(clientPkg.scripts.build, "tsc -b && vite build");
	assert.equal(serverPkg.scripts.build, "tsc -p tsconfig.json");
	for (const name of ["lint", "typecheck", "build"]) {
		assert.ok(rootPkg.scripts[name], `root script ${name}`);
	}
	const hook = readFileSync(join(repoRoot, ".husky/pre-push"), "utf8");
	const hookCommands = hook
		.split("\n")
		.map((l) => l.trim())
		.filter((l) => l.startsWith("make "));
	const prepushCommands = SCENARIOS.prepush.steps.map((s) => s.argv.join(" "));
	assert.deepEqual(hookCommands, ["make lint", "make build"]);
	assert.deepEqual(prepushCommands, hookCommands);
	for (const name of ["test:focused-server", "test:focused-client"]) {
		const { file, workspace } = SCENARIOS[name];
		assert.ok(existsSync(join(repoRoot, workspace, file)), `${name} file`);
	}
});

test("resolveColdTargets stays inside the root and refuses symlink escapes", () => {
	withTempDir((dir) => {
		const root = join(dir, "root");
		mkdirSync(join(root, "server/dist"), { recursive: true });
		mkdirSync(join(root, "node_modules/pkg/dist"), { recursive: true });
		const targets = resolveColdTargets(root);
		assert.deepEqual(targets, [join(root, "server/dist")]);
		assert.ok(!targets.some((t) => t.includes("node_modules/pkg")));

		const outside = join(dir, "outside");
		mkdirSync(outside);
		mkdirSync(join(root, "client/node_modules"), { recursive: true });
		symlinkSync(outside, join(root, "client/node_modules/.vite"));
		assert.throws(() => resolveColdTargets(root), /outside/);
	});
});

// ---- run --------------------------------------------------------------------

const identity = (argv) => argv;

test("runStep records exit code as failed without a timing wrapper", async () => {
	const step = await runStep({
		argv: [process.execPath, "-e", "process.exit(3)"],
		cwd: repoRoot,
		env: process.env,
		wrap: identity,
		sampler: null,
	});
	assert.equal(step.exitCode, 3);
	assert.equal(step.status, "failed");
	assert.ok(step.wallMs >= 0);
});

test("runStep measures CPU and peak RSS through the real time wrapper", {
	skip:
		!existsSync("/usr/bin/time") ||
		!["darwin", "linux"].includes(process.platform),
	timeout: 30000,
}, async () => {
	await withTempDirAsync(async (dir) => {
		const timeFile = join(dir, "step.time");
		const { wrap, parse } = platformTiming(timeFile);
		// Burn 400 ms of user CPU, not wall time: a busy machine can deschedule
		// the child for most of a wall-time window.
		const script =
			"const b = Buffer.alloc(100 * 2 ** 20); b.fill(1);" +
			"const start = process.cpuUsage().user; let x = 0;" +
			"while (process.cpuUsage().user - start < 400_000)" +
			" for (let i = 0; i < 1e6; i++) x++;";
		const step = await runStep({
			argv: [process.execPath, "-e", script],
			cwd: repoRoot,
			env: process.env,
			wrap,
			parseTime: parse,
			sampler: null,
			timeFile,
		});
		assert.equal(step.status, "ok");
		assert.ok(step.userS > 0.1, `userS ${step.userS}`);
		assert.ok(step.maxRssBytes > 100 * 2 ** 20, `maxRss ${step.maxRssBytes}`);
		assert.ok(step.wallMs > 0);
	});
});

test("abortAll kills the whole process group without orphans", {
	timeout: 15000,
}, async () => {
	await withTempDirAsync(async (dir) => {
		const pidFile = join(dir, "grandchild.pid");
		const script =
			"sleep 30 & echo $! > pid.tmp && mv pid.tmp grandchild.pid; wait";
		const pending = runStep({
			argv: ["sh", "-c", script],
			cwd: dir,
			env: process.env,
			wrap: identity,
			sampler: null,
		});
		let grandchild;
		let step;
		try {
			const deadline = Date.now() + 5000;
			while (!existsSync(pidFile) && Date.now() < deadline) {
				await new Promise((r) => setTimeout(r, 50));
			}
			grandchild = Number(readFileSync(pidFile, "utf8").trim());
			assert.ok(Number.isSafeInteger(grandchild) && grandchild > 0);
		} finally {
			abortAll("SIGTERM");
			step = await pending;
		}
		assert.equal(step.status, "signal");

		// A terminated grandchild can remain visible until its new parent reaps it.
		const deadline = Date.now() + 5000;
		while (true) {
			try {
				process.kill(grandchild, 0);
			} catch (error) {
				if (error.code === "ESRCH") return;
				throw error;
			}
			if (Date.now() >= deadline) {
				assert.fail(
					`Grandchild PID ${grandchild} still present 5s after abort`,
				);
			}
			await new Promise((r) => setTimeout(r, 50));
		}
	});
});

async function withTempDirAsync(run) {
	const dir = realpathSync(mkdtempSync(join(tmpdir(), "bench-test-")));
	try {
		return await run(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

// ---- report -----------------------------------------------------------------

test("renderReport prints tables, n/a for empty quiet sets and baseline warning", () => {
	const trial = {
		scenario: "lint",
		mode: "warm",
		trial: 1,
		status: "ok",
		noisy: true,
		wallMs: 1500,
		userS: 2,
		sysS: 0.5,
		maxRssBytes: 100 * 1024 * 1024,
		treeRssBytes: 200 * 1024 * 1024,
		loadBefore: 6,
		loadAfter: 6.5,
		steps: [],
	};
	const md = renderReport({
		meta: { baseline: false, mode: "warm", trials: 1, noisyLoad: 4.5 },
		env: { headSha: "abc", node: "v22.0.0" },
		trials: [trial],
	});
	assert.match(md, /not a baseline/i);
	assert.match(md, /\| lint \|/);
	assert.match(md, /n\/a/);
	assert.match(md, /OS page cache not purged/);
});

// ---- gate integration (C1a2) --------------------------------------------------

test("test:full is accepted warm, rejected cold, and runs through the gate", () => {
	const ok = parseArgs(["--scenarios", "test:full", "--trials", "1"]);
	assert.equal(ok.exitCode, undefined);
	assert.equal(
		parseArgs(["--scenarios", "test:full", "--mode", "cold"]).exitCode,
		2,
	);
	const { steps, warmup } = SCENARIOS["test:full"];
	assert.equal(warmup, false);
	assert.deepEqual(steps[0].argv, [
		"scripts/test-gate.sh",
		"npm",
		"run",
		"test",
	]);
	assert.equal(steps[0].gate, true);
});

test("test:server and test:client run one gated workspace suite outside the default set", () => {
	for (const workspace of ["server", "client"]) {
		const name = `test:${workspace}`;
		const { steps, warmup } = SCENARIOS[name];
		assert.equal(warmup, false);
		assert.equal(SCENARIOS[name].default, false);
		assert.deepEqual(steps[0].argv, [
			"scripts/test-gate.sh",
			"npm",
			"run",
			"test",
			`--workspace=${workspace}`,
		]);
		assert.equal(steps[0].gate, true);
		assert.ok(!DEFAULT_SCENARIOS.includes(name));
		assert.equal(
			parseArgs(["--scenarios", name, "--trials", "1"]).exitCode,
			undefined,
		);
		assert.equal(
			parseArgs(["--scenarios", name, "--peers", "../x"]).exitCode,
			2,
		);
		assert.equal(
			parseArgs(["--scenarios", name, "--mode", "cold"]).exitCode,
			2,
		);
	}
	assert.ok(DEFAULT_SCENARIOS.includes("test:full"));
	assert.ok(DEFAULT_SCENARIOS.includes("lint"));
	assert.equal(parseArgs([]).scenarios, DEFAULT_SCENARIOS);
});

test("--peers with an unknown scenario fails validation instead of throwing", () => {
	const parsed = parseArgs(["--scenarios", "nope", "--peers", "../x"]);
	assert.equal(parsed.exitCode, 2);
});

test("runStep maps exit 75 to skipped only for gate steps", async () => {
	const argv = [process.execPath, "-e", "process.exit(75)"];
	const base = {
		argv,
		cwd: repoRoot,
		env: process.env,
		wrap: identity,
		sampler: null,
	};
	assert.equal((await runStep({ ...base, gate: true })).status, "skipped");
	assert.equal((await runStep(base)).status, "failed");
});

test("summarizeScenario counts skipped separately from failed", () => {
	const s = summarizeScenario([
		{ status: "ok", wallMs: 10 },
		{ status: "skipped", wallMs: 1 },
		{ status: "failed", wallMs: 1 },
	]);
	assert.equal(s.total, 3);
	assert.equal(s.failed, 1);
	assert.equal(s.skipped, 1);
	assert.equal(s.all.wallMs.n, 1);
});

test("childEnv strips an inherited test-gate marker", () => {
	assert.deepEqual(childEnv({ PATH: "/bin", CAMEL_TEST_GATE_HELD: "123" }), {
		PATH: "/bin",
	});
});

test("runExitCode prefers interrupt, abort, failure, then skip", () => {
	assert.equal(
		runExitCode({
			interrupted: true,
			aborted: true,
			anyFailed: true,
			anySkipped: true,
		}),
		130,
	);
	assert.equal(runExitCode({ aborted: true, anyFailed: true }), 3);
	assert.equal(runExitCode({ anyFailed: true, anySkipped: true }), 1);
	assert.equal(runExitCode({ anySkipped: true }), 75);
	assert.equal(runExitCode({}), 0);
});

test("pre-push rejects mismatched refs and stops on lint or compiler failure", () => {
	withTempDir((dir) => {
		const hook = join(repoRoot, ".husky/pre-push");
		const sha = execFileSync("git", ["rev-parse", "HEAD"], {
			cwd: repoRoot,
			encoding: "utf8",
		}).trim();
		const stub = join(dir, "npm");
		writeFileSync(
			stub,
			'#!/bin/sh\necho "$@"\nif [ "$2" = "$FAIL_STEP" ]; then exit 7; fi\n',
			{ mode: 0o755 },
		);
		for (const [ref, fail, status, output] of [
			["bad", "", 1, []],
			[sha, "lint", 2, ["run lint"]],
			[sha, "build", 2, ["run lint", "run build"]],
			[sha, "", 0, ["run lint", "run build"]],
		]) {
			const r = spawnSync("sh", [hook], {
				cwd: repoRoot,
				input: `refs/heads/topic ${ref} refs/heads/topic old\n`,
				encoding: "utf8",
				env: {
					...process.env,
					PATH: dir + ":" + process.env.PATH,
					FAIL_STEP: fail,
				},
			});
			assert.equal(r.status, status, r.stderr);
			assert.deepEqual(
				r.stdout.split("\n").filter((line) => line.startsWith("run ")),
				output,
			);
		}
	});
});

// ---- step logs (issue #317) ---------------------------------------------------

test("runStep with logFile captures stdout and stderr of a failing step", async () => {
	await withTempDirAsync(async (dir) => {
		const logFile = join(dir, "step.log");
		const step = await runStep({
			argv: [
				process.execPath,
				"-e",
				"console.log('out-line'); console.error('err-line'); process.exit(1)",
			],
			cwd: repoRoot,
			env: process.env,
			wrap: identity,
			sampler: null,
			logFile,
		});
		assert.equal(step.status, "failed");
		const text = readFileSync(logFile, "utf8");
		assert.match(text, /out-line/);
		assert.match(text, /err-line/);
	});
});

test("runStep without logFile writes nothing", async () => {
	await withTempDirAsync(async (dir) => {
		await runStep({
			argv: [process.execPath, "-e", "console.log('x')"],
			cwd: dir,
			env: process.env,
			wrap: identity,
			sampler: null,
		});
		assert.deepEqual(readdirSync(dir), []);
	});
});

test("runStep with logFile survives a spawn error", async () => {
	await withTempDirAsync(async (dir) => {
		const logFile = join(dir, "missing.log");
		const step = await runStep({
			argv: [join(dir, "no-such-binary")],
			cwd: dir,
			env: process.env,
			wrap: identity,
			sampler: null,
			logFile,
		});
		assert.equal(step.status, "failed");
		assert.equal(step.exitCode, 127);
		assert.ok(existsSync(logFile));
	});
});

test("runStep rejects logFile together with an explicit stdio", () => {
	assert.throws(
		() =>
			runStep({
				argv: [process.execPath, "-e", ""],
				cwd: repoRoot,
				env: process.env,
				wrap: identity,
				sampler: null,
				stdio: "inherit",
				logFile: join(tmpdir(), "never.log"),
			}),
		/logFile/,
	);
});

test("runStep keeps the log of a skipped gate step and a signalled step", async () => {
	await withTempDirAsync(async (dir) => {
		const skippedLog = join(dir, "skipped.log");
		const skipped = await runStep({
			argv: [process.execPath, "-e", "console.log('busy'); process.exit(75)"],
			cwd: dir,
			env: process.env,
			wrap: identity,
			sampler: null,
			gate: true,
			logFile: skippedLog,
		});
		assert.equal(skipped.status, "skipped");
		assert.match(readFileSync(skippedLog, "utf8"), /busy/);
		const signalLog = join(dir, "signal.log");
		const signalled = await runStep({
			argv: [
				process.execPath,
				"-e",
				"console.log('before-kill'); process.kill(process.pid, 'SIGTERM')",
			],
			cwd: dir,
			env: process.env,
			wrap: identity,
			sampler: null,
			logFile: signalLog,
		});
		assert.equal(signalled.status, "signal");
		assert.match(readFileSync(signalLog, "utf8"), /before-kill/);
	});
});

test("stepLogName sanitizes scenario and label and omits a missing lane", () => {
	assert.equal(
		stepLogName({ scenario: "test:server", trial: 2, label: "test-gate" }),
		"test-server-t2-test-gate.log",
	);
	assert.equal(
		stepLogName({ scenario: "build", lane: "A", trial: 0, label: "npm run/x" }),
		"build-A-t0-npm-run-x.log",
	);
});

test("logTail keeps the last lines, strips ANSI and redacts", () => {
	const lines = Array.from({ length: 50 }, (_, i) => `line ${i}`);
	lines.push(
		"\u001b[31mFAIL\u001b[39m /Users/alice/repo/x.test.ts on alicehost",
	);
	const tail = logTail(lines.join("\n"), {
		home: "/Users/alice",
		user: "alice",
		host: "alicehost",
	});
	const out = tail.split("\n");
	assert.equal(out.length, 40);
	assert.equal(out[0], "line 11");
	assert.ok(!tail.includes("\u001b"));
	assert.doesNotMatch(tail, /alice/);
	assert.match(tail, /FAIL .*x\.test\.ts/);
});

test("renderReport lists kept logs of non-ok trials", () => {
	const md = renderReport({
		meta: { baseline: false, mode: "warm", trials: 1, noisyLoad: 4.5 },
		env: {},
		trials: [
			{
				scenario: "test:server",
				mode: "warm",
				trial: 1,
				status: "failed",
				noisy: false,
				wallMs: 1000,
				userS: 1,
				sysS: 1,
				loadBefore: 1,
				loadAfter: 1,
				steps: [
					{
						label: "test-gate",
						status: "failed",
						exitCode: 1,
						wallMs: 1000,
						log: "logs/test-server-t1-test-gate.log",
					},
				],
			},
		],
	});
	assert.match(md, /## Kept logs/);
	assert.match(md, /logs\/test-server-t1-test-gate\.log/);
});
