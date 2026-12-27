// End-to-end check of #475: Epics gather a project's tasks across phases with
// sprints off and on, the project page groups and filters by them, an Epic is
// never shown as a task, and only a member completes one. Also checks #569: the
// open project page catches up after its live connection was down.
//
// It lives in scripts/e2e/serial/ for the auth budget, see
// planning-preset.e2e.mjs.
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
const PROJECT = `E2E epics ${stamp}`;
const CHECKOUT = `Checkout ${stamp}`;
const DARK = `Dark theme ${stamp}`;
const OFFLINE = `Offline ${stamp}`;
const FORM = `Pay form ${stamp}`;
const RECEIPT = `Receipt mail ${stamp}`;
const SWITCH = `Theme switch ${stamp}`;
const LOOSE = `Loose end ${stamp}`;

let browser;
let context;
let page;
let workspaceId;
let project;
let phases;
let statuses;
/** Every task made here, for the clean-up. */
const taskIds = [];

const wsPath = (path) => `/api/workspaces/${workspaceId}${path}`;

async function csrfHeaders() {
	const cookies = await context.cookies(BASE_URL);
	const token = cookies.find((cookie) => cookie.name === "csrf_token")?.value;
	return token ? { "X-CSRF-Token": decodeURIComponent(token) } : {};
}

/** Calls the workspace API as the signed-in member. */
async function call(method, path, expected, data) {
	const res = await page.request.fetch(BASE_URL + wsPath(path), {
		method,
		headers: await csrfHeaders(),
		data,
	});
	assert.equal(
		res.status(),
		expected,
		`${method} ${path}: ${await res.text()}`,
	);
	return res.status() === 204 ? null : res.json();
}

const projectItems = async () =>
	(await call("GET", "/work-items", 200)).filter(
		(item) => item.projectId === project.id,
	);
const listEpics = async () =>
	(await call("GET", `/tracker/projects/${project.id}/epics`, 200)).epics;

async function epicNamed(title) {
	const epic = (await listEpics()).find((e) => e.title === title);
	assert.ok(epic, `the Epic ${title} exists`);
	return epic;
}

async function createTask(title, phase, epicId) {
	const task = await call("POST", "/work-items", 201, {
		title,
		projectId: project.id,
		phaseId: phases[phase],
		...(epicId && { epicId }),
	});
	taskIds.push(task.id);
	return task;
}

async function setStatus(title, status) {
	const { key, version } = (await projectItems()).find(
		(item) => item.title === title,
	);
	await call("PATCH", `/work-items/${key}`, 200, {
		version,
		statusId: statuses[status],
	});
}

/** Moves inside the app, without a page load. */
async function navigate(path) {
	await page.evaluate((to) => {
		history.pushState({}, "", to);
		dispatchEvent(new PopStateEvent("popstate"));
	}, path);
}

/** Loads the project page anew. */
async function load(query) {
	await page.goto(`${BASE_URL}/projects/${project.id}?${query}`);
	await page.getByRole("heading", { level: 1, name: PROJECT }).waitFor();
}

const pickView = (name) =>
	page
		.getByRole("group", { name: "View" })
		.getByRole("button", { name, exact: true })
		.click();

const drawer = (epic) =>
	page.getByRole("dialog", { name: epic.key, exact: true });
const task = (title) => page.getByText(title, { exact: true });
const openFilter = () =>
	page.getByRole("button", { name: /^Filter by epic/ }).click();

/** Opens the Epic's drawer from the filter's list. */
async function openEpic(epic) {
	await openFilter();
	await page
		.getByRole("button", { name: `Open details of ${epic.key}`, exact: true })
		.click();
	await drawer(epic).waitFor();
}

async function closeEpic(epic) {
	await drawer(epic)
		.getByRole("button", { name: "Close", exact: true })
		.click();
	await drawer(epic).waitFor({ state: "detached" });
	await page.waitForFunction(() =>
		document.activeElement
			?.getAttribute("aria-label")
			?.startsWith("Filter by epic"),
	);
}

/** Creates an Epic in the Planning view, then reads it in its drawer. */
async function createEpic(title, description) {
	await openFilter();
	await page.getByRole("button", { name: "New epic", exact: true }).click();
	const dialog = page.getByRole("dialog", { name: "New epic" });
	await dialog.getByLabel("Title").fill(title);
	await dialog.getByLabel("Description").fill(description);
	await dialog.getByRole("button", { name: "Create epic" }).click();
	await dialog.waitFor({ state: "detached" });
	const epic = await epicNamed(title);
	await page.getByText(`${epic.key} created`, { exact: true }).waitFor();
	await openEpic(epic);
	assert.equal(
		await drawer(epic).getByLabel("Description").inputValue(),
		description,
	);
	await drawer(epic).getByText("No tasks yet", { exact: true }).waitFor();
	await closeEpic(epic);
	return epic;
}

/** Reads the Epic's progress in its drawer. */
async function expectProgress(epic, words) {
	await openEpic(epic);
	await drawer(epic).getByText(words, { exact: true }).waitFor();
	await closeEpic(epic);
}

/** Waits for the given tasks, then checks that the others are not there. */
async function expectTasks(shown, hidden) {
	for (const title of shown) await task(title).first().waitFor();
	for (const title of hidden) assert.equal(await task(title).count(), 0, title);
}

before(async () => {
	browser = await chromium.launch();
	context = await browser.newContext({
		viewport: { width: 1280, height: 800 },
		reducedMotion: "reduce",
	});
	page = await context.newPage();
	page.setDefaultTimeout(15_000);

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

	project = await call("POST", "/tracker/projects", 201, { name: PROJECT });
	phases = {};
	for (const name of ["Design", "Build"]) {
		const path = `/tracker/projects/${project.id}/phases`;
		phases[name] = (await call("POST", path, 201, { name })).id;
	}
	const vocabulary = await call(
		"GET",
		"/tracker/vocabularies?kind=status",
		200,
	);
	statuses = Object.fromEntries(vocabulary.map(({ name, id }) => [name, id]));
});

after(async () => {
	// Best effort, also after a failed test. Deleting the project would only
	// release its tasks; it deletes the Epics.
	try {
		for (const id of taskIds) await call("DELETE", `/cards/${id}`, 204);
		await call("DELETE", `/tracker/projects/${project.id}`, 204);
	} catch {
		// A leftover test project is harmless.
	}
	await browser?.close();
});

test("Epics gather, group and filter tasks, and a member completes them", async (t) => {
	let checkout;
	let dark;
	let offline;

	await t.test("create Epics with sprints off and on", async () => {
		await navigate(`/projects/${project.id}?view=planning`);
		await page.getByRole("region", { name: "Open tasks" }).waitFor();
		checkout = await createEpic(CHECKOUT, "People can pay.");

		const { version, sprintsEnabled } = (
			await call("GET", "/tracker/projects", 200)
		).find(({ id }) => id === project.id);
		assert.equal(sprintsEnabled, false, "the first Epic needed no sprints");
		await call("PATCH", `/tracker/projects/${project.id}/settings`, 200, {
			version,
			sprintsEnabled: true,
		});
		await load("view=planning");
		dark = await createEpic(DARK, "Easy on the eyes.");
		offline = await createEpic(OFFLINE, "Works on a train.");
	});

	await t.test("put tasks of two phases in an Epic", async () => {
		const form = await createTask(FORM, "Design");
		await navigate(`/tracker/${form.key}`);
		await page.getByRole("button", { name: "Epic", exact: true }).click();
		const saved = page.waitForResponse(
			(res) =>
				res.request().method() === "PATCH" &&
				new URL(res.url()).pathname === wsPath(`/cards/${form.id}`),
		);
		await page
			.getByRole("option", { name: `${checkout.key} ${CHECKOUT}` })
			.click();
		assert.equal((await saved).status(), 200, "choosing the Epic is saved");

		await createTask(RECEIPT, "Build", checkout.id);
		await createTask(SWITCH, "Design", dark.id);
		await createTask(LOOSE, "Build");
		await setStatus(SWITCH, "Canceled");

		await load("view=planning");
		await expectProgress(checkout, "0 of 2 tasks");
		await expectProgress(dark, "No active work");
		await expectProgress(offline, "No tasks yet");
	});

	await t.test("group and filter by Epic, also after a reload", async () => {
		await pickView("Planning");
		await page
			.getByRole("combobox", { name: "Group by", exact: true })
			.selectOption("epic");
		const group = (name) => page.getByTestId(`phase-${name}`);
		const checkoutGroup = group(`${checkout.key} ${CHECKOUT}`);
		await checkoutGroup.getByText(FORM, { exact: true }).waitFor();
		await checkoutGroup.getByText(RECEIPT, { exact: true }).waitFor();
		await group("No Epic").getByText(LOOSE, { exact: true }).waitFor();

		const filter = page.getByLabel("Filter by Epic");
		await filter.selectOption(String(checkout.id));
		await group("No Epic").waitFor({ state: "detached" });
		await expectTasks([FORM, RECEIPT], [SWITCH, LOOSE]);

		const url = page.url();
		await page.reload();
		await expectTasks([FORM, RECEIPT], [SWITCH, LOOSE]);
		assert.equal(page.url(), url);
		assert.deepEqual(Object.fromEntries(new URL(url).searchParams), {
			view: "list",
			group: "epic",
			epic: String(checkout.id),
		});
		assert.equal(await filter.inputValue(), String(checkout.id));
		await checkoutGroup.waitFor();
		await pickView("Timeline");
		await expectTasks([FORM, RECEIPT], [SWITCH, LOOSE]);
	});

	await t.test("no Epic on the Board or in Unplaced", async () => {
		// An Epic has no column, so one that leaked in would be in Unplaced.
		const expectNoEpic = async () => {
			assert.equal(
				await page.getByRole("region", { name: "Unplaced" }).count(),
				0,
			);
			for (const { key, title } of [checkout, dark, offline]) {
				assert.equal(await task(key).count(), 0, key);
				assert.equal(await task(title).count(), 0, title);
			}
		};
		await pickView("Board");
		await page.getByRole("region", { name: "Backlog" }).waitFor();
		await expectTasks([FORM, RECEIPT], [SWITCH, LOOSE]);
		await expectNoEpic();
		await page.getByLabel("Filter by Epic").selectOption("");
		await expectTasks([FORM, RECEIPT, SWITCH, LOOSE], []);
		await expectNoEpic();
		assert.deepEqual(
			(await projectItems()).map(({ title }) => title).sort(),
			[FORM, LOOSE, RECEIPT, SWITCH].sort(),
		);
	});

	await t.test("finished tasks leave the Epic open until Done", async () => {
		await setStatus(RECEIPT, "Done");
		await load("view=planning");
		await openEpic(checkout);
		await drawer(checkout).getByText("1 of 2 tasks", { exact: true }).waitFor();

		// The last open task is finished in the browser.
		await drawer(checkout).getByRole("link", { name: FORM }).click();
		const { key } = (await projectItems()).find(({ title }) => title === FORM);
		const details = drawer({ key });
		await details.getByRole("button", { name: "Backlog", exact: true }).click();
		const finished = page.waitForResponse(
			(res) =>
				res.request().method() === "PATCH" &&
				new URL(res.url()).pathname.startsWith(wsPath("/work-items/")),
		);
		await details.getByRole("option", { name: /^Done/ }).click();
		assert.equal((await finished).status(), 200, "finishing the task succeeds");

		// The Epic below stays open and counts the task by itself.
		await details.getByRole("button", { name: "Close", exact: true }).click();
		await details.waitFor({ state: "detached" });
		await drawer(checkout).getByText("2 of 2 tasks", { exact: true }).waitFor();
		const state = drawer(checkout).getByLabel("State", { exact: true });
		assert.equal(await state.inputValue(), "planned");
		assert.equal((await epicNamed(CHECKOUT)).state, "planned");

		const completed = page.waitForResponse(
			(res) =>
				res.request().method() === "PATCH" &&
				new URL(res.url()).pathname === wsPath(`/tracker/epics/${checkout.id}`),
		);
		await state.selectOption("done");
		assert.equal((await completed).status(), 200, "completing it succeeds");
		await load("view=planning");
		await openEpic(checkout);
		assert.equal(await state.inputValue(), "done");
	});
});

test("the project page shows what changed while it was offline", {
	timeout: 60_000,
}, async () => {
	const stream = (url) => url.pathname === wsPath("/events/stream");
	const renamed = `${RECEIPT} renamed`;
	// Until the page is ready every stream ends at once, so the browser keeps
	// connecting again. Then the next attempt waits, as when the server is away.
	let ready = false;
	let release;
	const released = new Promise((resolve) => {
		release = resolve;
	});
	let held;
	const down = new Promise((resolve) => {
		held = resolve;
	});
	await page.route(stream, async (route) => {
		if (!ready) {
			return route.fulfill({
				contentType: "text/event-stream",
				body: "retry: 500\n\n",
			});
		}
		held();
		await released;
		// A stream the page closed meanwhile cannot be continued.
		return route.continue().catch(() => undefined);
	});

	const isListLoad = (request) =>
		request.method() === "GET" &&
		new URL(request.url()).pathname === wsPath("/work-items");
	const loads = new Set();
	const started = (request) => isListLoad(request) && loads.add(request);
	const ended = (request) => loads.delete(request);
	page.on("request", started);
	page.on("requestfinished", ended);
	page.on("requestfailed", ended);

	try {
		await load("view=list");
		await task(RECEIPT).waitFor();
		ready = true;
		await down;
		// A load of the last connection must not bring the new title.
		while (loads.size > 0) await page.waitForTimeout(100);

		const { id, version } = (await projectItems()).find(
			({ title }) => title === RECEIPT,
		);
		await call("PATCH", `/cards/${id}`, 200, { version, title: renamed });
		await page.waitForTimeout(1000);
		await expectTasks([RECEIPT], [renamed]);

		release();
		await expectTasks([renamed], [RECEIPT]);
	} finally {
		release();
		page.off("request", started);
		page.off("requestfinished", ended);
		page.off("requestfailed", ended);
		await page.unroute(stream);
	}
});
