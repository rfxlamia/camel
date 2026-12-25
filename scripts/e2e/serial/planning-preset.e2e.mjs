// End-to-end check of #470: a planning preset sets up only the project that
// was just created, skipping it changes nothing, and the project tour works
// with the keyboard alone.
//
// It lives in scripts/e2e/serial/ for the auth budget: the main e2e step sits
// near its limit, the serial step starts with a fresh one. The files there run
// one at a time (--test-concurrency=1), because board-drag.e2e.mjs gives the
// same account a second workspace for a while.
//
// Needs a running Camel (client + server) with the seeded demo account able to
// sign in, as the UI screenshots workflow sets up.
// Usage: BASE_URL=http://127.0.0.1:5173 npm run test:e2e:serial

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const USERNAME = process.env.DEMO_USERNAME ?? "demo";
const PASSWORD = process.env.DEMO_PASSWORD ?? "password";

const stamp = Date.now();
const EXISTING = `E2E existing ${stamp}`;
const SCRUM = `E2E scrum ${stamp}`;
const SKIPPED = `E2E skipped ${stamp}`;

let browser;
let context;
let page;
let workspaceId;
/** The project that was there first, as the API returned it. */
let existing;
/** Every write the page sends to a workspace, as "METHOD path". */
const writes = [];

const wsPath = (path) => `/api/workspaces/${workspaceId}${path}`;
const settingsPath = (id) => wsPath(`/tracker/projects/${id}/settings`);
const patches = () => writes.filter((write) => write.startsWith("PATCH "));

async function csrfHeaders() {
	const cookies = await context.cookies(BASE_URL);
	const token = cookies.find((cookie) => cookie.name === "csrf_token")?.value;
	return token ? { "X-CSRF-Token": decodeURIComponent(token) } : {};
}

async function listProjects() {
	const res = await page.request.get(BASE_URL + wsPath("/tracker/projects"));
	assert.equal(res.status(), 200, "listing the projects succeeds");
	return res.json();
}

async function projectNamed(name) {
	const project = (await listProjects()).find((p) => p.name === name);
	assert.ok(project, `the project ${name} exists`);
	return project;
}

const settingsOf = ({ sprintsEnabled, timeEstimatesEnabled }) => ({
	sprintsEnabled,
	timeEstimatesEnabled,
});

/** Moves inside the app, without a page load. */
async function navigate(path) {
	await page.evaluate((to) => {
		history.pushState({}, "", to);
		dispatchEvent(new PopStateEvent("popstate"));
	}, path);
}

const waitForFocus = (name) =>
	page.waitForFunction((expected) => {
		const el = document.activeElement;
		return (el?.getAttribute("aria-label") ?? el?.textContent) === expected;
	}, name);

/** Creates a project from its name alone and waits for the question. */
async function createProject(name) {
	await page.getByRole("button", { name: "New project" }).first().click();
	await page.locator("#tracker-project-create-name").fill(name);
	await page.keyboard.press("Enter");
	const question = page.getByRole("dialog", {
		name: "How does your team work?",
	});
	await question.waitFor();
	return question;
}

async function expectTourStep(title) {
	await page
		.locator(".driver-popover-title")
		.getByText(title, { exact: true })
		.waitFor();
	// Driver.js drops arrow keys until the frame after a step shows.
	await page.evaluate(() => new Promise(requestAnimationFrame));
}

/** The boxes follow the saved project, so wait for a state. */
async function expectSettingsDialog({ sprints, estimates }) {
	await page
		.getByRole("button", { name: "Project settings", exact: true })
		.click();
	const dialog = page.getByRole("dialog", { name: "Project settings" });
	for (const [name, checked] of [
		["Sprint planning", sprints],
		["Time estimates", estimates],
	]) {
		await dialog.getByRole("checkbox", { name, checked }).waitFor();
	}
	await page.keyboard.press("Escape");
	await dialog.waitFor({ state: "detached" });
}

before(async () => {
	browser = await chromium.launch();
	context = await browser.newContext({
		viewport: { width: 1280, height: 800 },
		reducedMotion: "reduce",
	});
	page = await context.newPage();
	page.on("request", (request) => {
		const { pathname } = new URL(request.url());
		if (request.method() === "GET") return;
		if (!pathname.startsWith("/api/workspaces/")) return;
		// The app sends these by itself, every 25 seconds.
		if (pathname.endsWith("/presence/heartbeat")) return;
		writes.push(`${request.method()} ${pathname}`);
	});

	await page.goto(`${BASE_URL}/login`);
	await page.getByPlaceholder("Username").fill(USERNAME);
	await page.getByPlaceholder("Password").fill(PASSWORD);
	await page.getByRole("button", { name: "Sign in", exact: true }).click();
	await page.waitForURL((url) => url.pathname.startsWith("/board"), {
		timeout: 30_000,
	});
	const res = await page.request.get(`${BASE_URL}/api/workspaces`);
	assert.equal(res.status(), 200);
	const { workspaces } = await res.json();
	assert.equal(
		workspaces.length,
		1,
		"the account has one workspace (did another e2e test leave one behind?)",
	);
	workspaceId = workspaces[0].id;

	const headers = await csrfHeaders();
	const created = await page.request.post(
		BASE_URL + wsPath("/tracker/projects"),
		{ headers, data: { name: EXISTING } },
	);
	assert.equal(created.status(), 201, "creating the existing project succeeds");
	const { id, version } = await created.json();
	const configured = await page.request.patch(BASE_URL + settingsPath(id), {
		headers,
		data: { version, timeEstimatesEnabled: true },
	});
	assert.equal(configured.status(), 200, "configuring it succeeds");
	existing = await projectNamed(EXISTING);
});

after(async () => {
	// Best effort, found by name so that a failed test leaves none behind.
	try {
		const headers = await csrfHeaders();
		for (const { id, name } of await listProjects()) {
			if (![EXISTING, SCRUM, SKIPPED].includes(name)) continue;
			await page.request.delete(BASE_URL + wsPath(`/tracker/projects/${id}`), {
				headers,
			});
		}
	} catch {
		// A leftover test project is harmless.
	}
	await browser?.close();
});

test("a preset sets up only the new project, and the tour runs by keyboard", async () => {
	await navigate("/projects");
	const question = await createProject(SCRUM);
	const scrum = await projectNamed(SCRUM);
	assert.deepEqual(
		settingsOf(scrum),
		{ sprintsEnabled: false, timeEstimatesEnabled: false },
		"the project is saved before the question is answered",
	);

	await question
		.getByRole("radio", { name: "We plan in short cycles" })
		.check();
	const saved = page.waitForResponse(
		(res) =>
			res.request().method() === "PATCH" &&
			new URL(res.url()).pathname === settingsPath(scrum.id),
	);
	await question.getByRole("button", { name: "Use Scrum" }).click();
	assert.equal((await saved).status(), 200, "saving the preset succeeds");
	await page.getByRole("dialog", { name: "Your project is set up" }).waitFor();
	assert.deepEqual(patches(), [`PATCH ${settingsPath(scrum.id)}`]);

	const before = [...writes];
	await waitForFocus("Open project");
	await page.keyboard.press("Shift+Tab");
	await waitForFocus("Take the tour");
	await page.keyboard.press("Enter");
	// A new project has no view of its own yet, so it opens on Timeline.
	await page.waitForURL(`${BASE_URL}/projects/${scrum.id}?view=timeline`);
	await expectTourStep("Four views of one project");
	await page.keyboard.press("ArrowRight");
	await expectTourStep("Phases");
	await page.keyboard.press("ArrowRight");
	await expectTourStep("Project settings");
	await page.keyboard.press("ArrowLeft");
	await expectTourStep("Phases");
	await page.keyboard.press("Escape");
	await page.locator(".driver-popover").waitFor({ state: "detached" });
	await waitForFocus("Project settings");

	// The search shortcut works everywhere: the tour ends and search is usable.
	await page.keyboard.press("Enter");
	await page.getByRole("button", { name: "Take the tour" }).click();
	await expectTourStep("Four views of one project");
	await page.keyboard.press("Control+K");
	const search = page.getByRole("combobox", { name: /^Search tasks/ });
	await page.locator(".driver-popover").waitFor({ state: "detached" });
	await search.click();
	await page.keyboard.type("road");
	assert.equal(await search.inputValue(), "road");
	await page.keyboard.press("Escape");
	await search.waitFor({ state: "detached" });
	assert.deepEqual(writes, before, "the tour writes nothing");

	await navigate("/projects");
	const second = await createProject(SKIPPED);
	await second.getByRole("button", { name: "Skip", exact: true }).click();
	await second.waitFor({ state: "detached" });
	await waitForFocus("New project");
	assert.deepEqual(patches(), [`PATCH ${settingsPath(scrum.id)}`]);
});

test("the settings survive a page load", async () => {
	const scrum = await projectNamed(SCRUM);
	const skipped = await projectNamed(SKIPPED);
	await page.evaluate(() => {
		window.e2eBeforePageLoad = true;
	});
	await page.goto(`${BASE_URL}/projects/${scrum.id}`);
	await page.getByRole("heading", { level: 1, name: SCRUM }).waitFor();
	assert.equal(
		await page.evaluate(() => window.e2eBeforePageLoad),
		undefined,
		"the page was loaded again",
	);

	// Opening the dialog also shows that no tour or question is in the way.
	await expectSettingsDialog({ sprints: true, estimates: false });
	assert.equal(await page.locator(".driver-popover").count(), 0);
	for (const [project, expected] of [
		[skipped, { sprints: false, estimates: false }],
		[existing, { sprints: false, estimates: true }],
	]) {
		await navigate(`/projects/${project.id}`);
		await page.getByRole("heading", { level: 1, name: project.name }).waitFor();
		await expectSettingsDialog(expected);
	}

	assert.deepEqual(settingsOf(scrum), {
		sprintsEnabled: true,
		timeEstimatesEnabled: false,
	});
	assert.deepEqual(settingsOf(skipped), {
		sprintsEnabled: false,
		timeEstimatesEnabled: false,
	});
	const now = await projectNamed(EXISTING);
	assert.deepEqual(settingsOf(now), settingsOf(existing));
	assert.equal(now.version, existing.version, "nothing touched it");
});
