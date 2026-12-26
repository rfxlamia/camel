import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import yaml from "js-yaml";

const workflowText = readFileSync(
	new URL("../.github/workflows/ci.yml", import.meta.url),
	"utf8",
);
const workflow = yaml.load(workflowText);
const jobs = workflow.jobs;
const allRunCommands = Object.values(jobs)
	.flatMap((job) => job.steps ?? [])
	.map((step) => step.run ?? "")
	.join("\n");

test("path-aware CI has the expected jobs and event filters", () => {
	assert.deepEqual(
		Object.keys(jobs).sort(),
		[
			"changes",
			"ci-ok",
			"client-unit",
			"db-integration",
			"guards-lint-typecheck",
			"llm-integration",
			"server-unit",
		].sort(),
	);
	assert.ok(
		Object.hasOwn(workflow.on, "pull_request"),
		"pull_request trigger must exist",
	);
	assert.ok(
		workflow.on.pull_request == null ||
			workflow.on.pull_request.branches === undefined,
		"pull_request must not be limited to a base branch",
	);
	assert.deepEqual(workflow.on.pull_request?.types, [
		"opened",
		"synchronize",
		"reopened",
		"edited",
	]);
	assert.deepEqual(workflow.on.push.branches, ["main"]);
	assert.match(workflowText, /dorny\/paths-filter@[0-9a-f]{40} # v3/);
	assert.deepEqual(workflow.permissions, {
		contents: "read",
		"pull-requests": "read",
	});
	const filterStep = jobs.changes.steps.find((step) => step.id === "filter");
	const filterConfig = yaml.load(filterStep.with.filters);
	assert.equal(filterStep.if, "github.event_name == 'pull_request'");
	assert.deepEqual(filterConfig, {
		shared: [
			"package.json",
			"package-lock.json",
			".github/**",
			"biome.json",
			".nvmrc",
			"Dockerfile",
			"docker-compose.yml",
		],
		server: ["server/**"],
		client: ["client/**"],
		scripts: [
			"scripts/**",
			".husky/**",
			"Makefile",
			"CLAUDE.md",
			"AGENTS.md",
			".gitignore",
		],
		integration_selector: ["scripts/list-integration-tests.mjs"],
	});
	assert.equal(
		jobs.changes.outputs.integration_selector,
		"${{ steps.filter.outputs.integration_selector }}",
	);
});

test("every worker gates only on changes and forces execution on main pushes", () => {
	for (const name of [
		"guards-lint-typecheck",
		"server-unit",
		"client-unit",
		"db-integration",
		"llm-integration",
	]) {
		assert.deepEqual(
			jobs[name].needs,
			["changes"],
			`${name} needs only changes`,
		);
		assert.match(jobs[name].if, /github\.event_name == 'push'/);
		assert.match(jobs[name].if, /needs\.changes\.outputs\.shared == 'true'/);
	}
	for (const [name, output] of [
		["guards-lint-typecheck", "scripts"],
		["guards-lint-typecheck", "server"],
		["guards-lint-typecheck", "client"],
		["server-unit", "server"],
		["client-unit", "client"],
		["db-integration", "server"],
		["db-integration", "integration_selector"],
		["llm-integration", "server"],
	]) {
		assert.match(
			jobs[name].if,
			new RegExp(`needs\\.changes\\.outputs\\.${output} == 'true'`),
		);
	}
});

test("ci-ok always evaluates all jobs and rejects failures or cancellations", () => {
	assert.equal(jobs["ci-ok"].name, "ci-ok");
	assert.equal(jobs["ci-ok"].if, "always()");
	assert.deepEqual(
		[...jobs["ci-ok"].needs].sort(),
		[
			"changes",
			"guards-lint-typecheck",
			"server-unit",
			"client-unit",
			"db-integration",
			"llm-integration",
		].sort(),
	);
	const failureStep = jobs["ci-ok"].steps[0];
	assert.match(failureStep.run, /exit 1/);
	assert.match(
		jobs["ci-ok"].steps[1].name,
		/successful or intentionally skipped/,
	);
	const aggregateCondition = failureStep.if;
	for (const name of [
		"changes",
		"guards-lint-typecheck",
		"server-unit",
		"client-unit",
		"db-integration",
		"llm-integration",
	]) {
		assert.match(
			aggregateCondition,
			new RegExp(`needs\\.${name}\\.result == 'failure'`),
		);
		assert.match(
			aggregateCondition,
			new RegExp(`needs\\.${name}\\.result == 'cancelled'`),
		);
	}
});

test("CI preserves all prior guard and test commands with explicit worker limits", () => {
	for (const command of [
		"check:mutation-routing",
		"check:event-write-routing",
		"check:feature-modules",
		"check:inline-400",
		"test:guards",
		"test:feature-modules",
		"npm run lint",
		"npm run typecheck",
		"--maxWorkers=4",
		"--maxWorkers=2",
	]) {
		assert.ok(
			allRunCommands.includes(command),
			`missing CI command ${command}`,
		);
	}
});

test("DB job uses the tested selector and preserves serialized Vitest execution", () => {
	const dbCommands = jobs["db-integration"].steps
		.map((step) => step.run ?? "")
		.join("\n");
	assert.match(dbCommands, /list-integration-tests\.mjs/);
	const serverPackage = JSON.parse(
		readFileSync(new URL("../server/package.json", import.meta.url), "utf8"),
	);
	assert.match(
		serverPackage.scripts["test:integration:routes"],
		/--no-file-parallelism/,
	);
	assert.match(dbCommands, /Selected integration test files:/);
});

test("client unit tests run on Node 22 and Node 26 (issue #260)", () => {
	const clientUnit = jobs["client-unit"];
	assert.deepEqual(clientUnit.strategy?.matrix?.node, [22, 26]);
	assert.equal(clientUnit.strategy["fail-fast"], false);
	const setupNode = clientUnit.steps.find((step) =>
		step.uses?.startsWith("actions/setup-node@"),
	);
	assert.equal(setupNode.with["node-version"], "${{ matrix.node }}");
	assert.deepEqual(
		Object.keys(jobs).filter((name) => jobs[name].strategy),
		["client-unit"],
		"only client-unit runs a Node matrix",
	);
	const ifs = clientUnit.steps.map((step) => step.if ?? "").join("\n");
	assert.match(ifs, /matrix\.node == 26/, "coverage runs on the Node 26 leg");
	assert.doesNotMatch(ifs, /matrix\.node == 22/);
});

test("Node 26 is the default in .nvmrc, CI and the Docker image (issue #260)", () => {
	const nvmrc = readFileSync(
		new URL("../.nvmrc", import.meta.url),
		"utf8",
	).trim();
	assert.equal(nvmrc, "26");

	const uiWorkflow = yaml.load(
		readFileSync(
			new URL("../.github/workflows/ui-screenshots.yml", import.meta.url),
			"utf8",
		),
	);
	const setupSteps = [
		...Object.entries(jobs),
		...Object.entries(uiWorkflow.jobs).map(([n, j]) => [`ui:${n}`, j]),
	]
		.filter(([name]) => name !== "client-unit")
		.flatMap(([name, job]) =>
			(job.steps ?? [])
				.filter((step) => step.uses?.startsWith("actions/setup-node@"))
				.map((step) => [name, step]),
		);
	assert.ok(setupSteps.length >= 5, "found the setup-node steps");
	for (const [name, step] of setupSteps) {
		assert.equal(
			step.with["node-version-file"],
			".nvmrc",
			`${name} reads .nvmrc`,
		);
		assert.equal(
			step.with["node-version"],
			undefined,
			`${name} pins no version`,
		);
	}

	const dockerfile = readFileSync(
		new URL("../Dockerfile", import.meta.url),
		"utf8",
	);
	const froms = [...dockerfile.matchAll(/^FROM (\S+)/gm)].map((m) => m[1]);
	assert.deepEqual(froms, [`node:${nvmrc}-alpine`, `node:${nvmrc}-alpine`]);
});

test("local Vitest worker configuration remains untouched", () => {
	for (const config of ["server/vitest.config.ts", "client/vitest.config.ts"]) {
		const text = readFileSync(new URL(`../${config}`, import.meta.url), "utf8");
		assert.match(text, /maxWorkers:\s*1/);
	}
});

test("the UI job runs the focus picker e2e with focus mode on, after its own login-limit reset (#363)", () => {
	const uiWorkflow = yaml.load(
		readFileSync(
			new URL("../.github/workflows/ui-screenshots.yml", import.meta.url),
			"utf8",
		),
	);
	const job = uiWorkflow.jobs.screenshots;
	assert.equal(job.env.FOCUS_MODE_ENABLED, "true");

	const pkg = JSON.parse(
		readFileSync(new URL("../package.json", import.meta.url), "utf8"),
	);
	assert.equal(
		pkg.scripts["test:e2e:focus"],
		'node --test "scripts/e2e/focus/*.e2e.mjs"',
	);

	const names = job.steps.map((step) => step.name);
	const mainE2e = names.indexOf("Run e2e tests");
	const reset = names.indexOf(
		"Reset the auth rate limit again (CI Redis only)",
	);
	const focus = names.indexOf("Run focus e2e tests");
	assert.ok(mainE2e >= 0, "the main e2e step exists");
	assert.ok(reset > mainE2e, "a second reset follows the main e2e run");
	assert.ok(focus > reset, "the focus e2e runs after the second reset");

	const resetStep = job.steps[reset];
	const focusStep = job.steps[focus];
	assert.match(resetStep.run, /ratelimit:auth:ip:\*/);
	assert.match(focusStep.run, /npm run test:e2e:focus/);
	assert.equal(focusStep.env.BASE_URL, "http://127.0.0.1:5173");
	for (const step of [resetStep, focusStep]) {
		assert.equal(
			step.if,
			"${{ !cancelled() }}",
			`${step.name} runs after a failed main e2e`,
		);
	}
});

test("the UI job runs the invite link e2e after the focus e2e and its own login-limit reset (#359)", () => {
	const uiWorkflow = yaml.load(
		readFileSync(
			new URL("../.github/workflows/ui-screenshots.yml", import.meta.url),
			"utf8",
		),
	);
	const job = uiWorkflow.jobs.screenshots;
	const pkg = JSON.parse(
		readFileSync(new URL("../package.json", import.meta.url), "utf8"),
	);
	assert.equal(
		pkg.scripts["test:e2e:invite"],
		'node --test "scripts/e2e/invite/*.e2e.mjs"',
	);
	// The main run's glob must not pick it up and spend the shared budget.
	assert.doesNotMatch(pkg.scripts["test:e2e"], /e2e\/invite/);

	const names = job.steps.map((step) => step.name);
	const focus = names.indexOf("Run focus e2e tests");
	const reset = names.indexOf(
		"Reset the auth rate limit for the invite e2e (CI Redis only)",
	);
	const invite = names.indexOf("Run invite link e2e tests");
	assert.ok(focus >= 0 && reset > focus, "a reset follows the focus e2e");
	assert.ok(invite > reset, "the invite e2e runs after that reset");

	const resetStep = job.steps[reset];
	const inviteStep = job.steps[invite];
	assert.match(resetStep.run, /ratelimit:auth:ip:\*/);
	assert.match(inviteStep.run, /npm run test:e2e:invite/);
	assert.equal(inviteStep.env.BASE_URL, "http://127.0.0.1:5173");
	assert.ok(job.env.DATABASE_URL, "the job gives the e2e its database");
	for (const step of [resetStep, inviteStep]) {
		assert.equal(step.if, "${{ !cancelled() }}");
	}
});

test("the UI job runs the conversion e2e after the invite e2e and its own login-limit reset (#556)", () => {
	const uiWorkflow = yaml.load(
		readFileSync(
			new URL("../.github/workflows/ui-screenshots.yml", import.meta.url),
			"utf8",
		),
	);
	const job = uiWorkflow.jobs.screenshots;
	const pkg = JSON.parse(
		readFileSync(new URL("../package.json", import.meta.url), "utf8"),
	);
	assert.equal(
		pkg.scripts["test:e2e:convert"],
		'node --test "scripts/e2e/convert/*.e2e.mjs"',
	);
	// The main run's glob must not pick it up and spend the shared budget.
	assert.doesNotMatch(pkg.scripts["test:e2e"], /e2e\/convert/);

	const names = job.steps.map((step) => step.name);
	const invite = names.indexOf("Run invite link e2e tests");
	const reset = names.indexOf(
		"Reset the auth rate limit for the conversion e2e (CI Redis only)",
	);
	const convert = names.indexOf("Run conversion e2e tests");
	assert.ok(invite >= 0 && reset > invite, "a reset follows the invite e2e");
	assert.ok(convert > reset, "the conversion e2e runs after that reset");

	const resetStep = job.steps[reset];
	const convertStep = job.steps[convert];
	assert.match(resetStep.run, /ratelimit:auth:ip:\*/);
	assert.match(convertStep.run, /npm run test:e2e:convert/);
	assert.equal(convertStep.env.BASE_URL, "http://127.0.0.1:5173");
	for (const step of [resetStep, convertStep]) {
		assert.equal(step.if, "${{ !cancelled() }}");
	}
});

test("the UI job runs the custom columns e2e after the conversion e2e and its own login-limit reset (#472)", () => {
	const uiWorkflow = yaml.load(
		readFileSync(
			new URL("../.github/workflows/ui-screenshots.yml", import.meta.url),
			"utf8",
		),
	);
	const job = uiWorkflow.jobs.screenshots;
	const pkg = JSON.parse(
		readFileSync(new URL("../package.json", import.meta.url), "utf8"),
	);
	assert.equal(
		pkg.scripts["test:e2e:columns"],
		'node --test "scripts/e2e/columns/*.e2e.mjs"',
	);
	// The main run's glob must not pick it up and spend the shared budget.
	assert.doesNotMatch(pkg.scripts["test:e2e"], /e2e\/columns/);

	const names = job.steps.map((step) => step.name);
	const before = names.indexOf("Run conversion e2e tests");
	const reset = names.indexOf(
		"Reset the auth rate limit for the custom columns e2e (CI Redis only)",
	);
	const columns = names.indexOf("Run custom columns e2e tests");
	assert.ok(
		before >= 0 && reset > before,
		"a reset follows the conversion e2e",
	);
	assert.ok(columns > reset, "the custom columns e2e runs after that reset");

	const resetStep = job.steps[reset];
	const columnsStep = job.steps[columns];
	assert.match(resetStep.run, /ratelimit:auth:ip:\*/);
	assert.match(columnsStep.run, /npm run test:e2e:columns/);
	assert.equal(columnsStep.env.BASE_URL, "http://127.0.0.1:5173");
	for (const step of [resetStep, columnsStep]) {
		assert.equal(step.if, "${{ !cancelled() }}");
	}
});

test("the UI job runs the serial card-drag e2e after the main e2e and its own login-limit reset (#496)", () => {
	const uiWorkflow = yaml.load(
		readFileSync(
			new URL("../.github/workflows/ui-screenshots.yml", import.meta.url),
			"utf8",
		),
	);
	const job = uiWorkflow.jobs.screenshots;
	const pkg = JSON.parse(
		readFileSync(new URL("../package.json", import.meta.url), "utf8"),
	);
	assert.equal(pkg.scripts["test:e2e"], 'node --test "scripts/e2e/*.e2e.mjs"');
	// One file at a time: board-drag gives the demo account a second workspace
	// while it runs, and a sign-in then has no workspace chosen.
	assert.equal(
		pkg.scripts["test:e2e:serial"],
		'node --test --test-concurrency=1 "scripts/e2e/serial/*.e2e.mjs"',
	);
	// A recursive glob such as scripts/e2e/** would put card-drag back on the
	// shared login budget. The exact string above is the guard; this is the
	// same shape as the invite check.
	assert.doesNotMatch(pkg.scripts["test:e2e"], /e2e\/serial/);

	const names = job.steps.map((step) => step.name);
	const mainE2e = names.indexOf("Run e2e tests");
	const reset = names.indexOf(
		"Reset the auth rate limit for the serial e2e (CI Redis only)",
	);
	const serial = names.indexOf("Run serial e2e tests");
	const focusReset = names.indexOf(
		"Reset the auth rate limit again (CI Redis only)",
	);
	assert.ok(mainE2e >= 0 && reset > mainE2e, "a reset follows the main e2e");
	assert.ok(serial > reset, "the serial e2e runs after that reset");
	assert.ok(
		focusReset > serial,
		"the focus reset still follows the serial e2e",
	);

	const resetStep = job.steps[reset];
	const serialStep = job.steps[serial];
	assert.match(resetStep.run, /ratelimit:auth:ip:\*/);
	assert.match(serialStep.run, /npm run test:e2e:serial/);
	assert.equal(serialStep.env.BASE_URL, "http://127.0.0.1:5173");
	assert.equal(serialStep.env.E2E_BROWSERS, "chromium,webkit");
	for (const step of [resetStep, serialStep]) {
		assert.equal(step.if, "${{ !cancelled() }}");
	}
});
