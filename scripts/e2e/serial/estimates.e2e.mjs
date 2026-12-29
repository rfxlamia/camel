// End-to-end check of #410: a project estimates its Tasks in time. Estimates
// are set, asked for, drafted, submitted, changed, counted from the Subtasks
// and back, turned off and on, and read in the history of an ended sprint. A
// second session of the same account keeps Planning open and must follow
// without a reload, and a project without estimates shows nothing of them.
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
const TIMEOUT = 15_000;

const stamp = Date.now();
// The sidebar shows these, so they do not say what must be absent.
const PROJECT = `E2E timed ${stamp}`;
const PLAIN = `E2E untimed ${stamp}`;
const PLAIN_TASK = `Plain work ${stamp}`;
const SPRINT = "Sprint 1";
const NONE = "No sprint";
const ASKED = "Estimates asked of you";

let browser;
let context;
/** The member who does the work. */
let page;
/** The same member elsewhere, with Planning open the whole time. */
let watcher;
let workspaceId;
/** The signed-in member. */
let me;
let project;
let plain;
/** The Tasks made here, by title. */
const tasks = {};
let subtask;
/** Page loads and address changes in the second session. */
let reloads = 0;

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

async function createTask(title, projectId = project.id) {
	tasks[title] = await call("POST", "/work-items", 201, {
		title,
		projectId,
		assigneeIds: [me.id],
	});
}

/** Opens Planning's Sprint history, which starts closed (#602). */
async function openSprintHistory(session) {
	const summary = session
		.locator("summary")
		.filter({ hasText: /^Sprint history \(\d+\)$/ });
	await summary.waitFor();
	if (!(await summary.evaluate(({ parentElement }) => parentElement.open)))
		await summary.click();
}

/** Moves inside the app, without a page load. */
async function navigate(path) {
	await page.evaluate((to) => {
		history.pushState({}, "", to);
		dispatchEvent(new PopStateEvent("popstate"));
	}, path);
}

const button = (name) => page.getByRole("button", { name, exact: true });
const group = (session, name) =>
	session.getByRole("region", { name, exact: true });
const both = (check) => Promise.all([page, watcher].map(check));

async function openPlanning(name = SPRINT) {
	await navigate(`/projects/${project.id}?view=planning`);
	await group(page, name).waitFor();
}

/** Opens a Task's own page and waits until it shows that Task. */
async function openTask(title) {
	await navigate(`/tracker/${tasks[title].key}`);
	await page.waitForFunction(
		(shown) => document.querySelector("#tracker-title")?.value === shown,
		title,
	);
}

/** A Task's line in the sprint. */
const row = (session, title) =>
	group(session, SPRINT).getByRole("link", { name: tasks[title].key });
/** Waits until both sessions show the sprint's total. */
const bothTotal = (text) =>
	both((session) =>
		group(session, SPRINT).getByText(text, { exact: true }).waitFor(),
	);
/** Waits until both sessions show a Task's estimate on its line. */
const bothRow = (title, text) =>
	both((session) =>
		row(session, title).getByText(text, { exact: true }).waitFor(),
	);
/** The place where a session answers what it was asked for a Task. */
const answerForm = (session, title) =>
	session.getByRole("form", {
		name: `Your estimate for ${tasks[title].key}`,
		exact: true,
	});

/** The words an estimate or a total can have, wherever it is shown. */
const ESTIMATE_TEXT =
	/^(\d+h( \d+m)?|\d+m)(, \d+ not fully estimated)?$|^Not(hing)? estimated$|not estimated$/;
/** Checks that a page shows no estimate and no way to ask for one. */
async function expectNoEstimates(session) {
	assert.equal(await session.getByText(ESTIMATE_TEXT).count(), 0);
	for (const [role, name] of [
		["button", /estimate/i],
		["heading", /estimate/i],
		["form", /estimate/i],
	])
		assert.equal(await session.getByRole(role, { name }).count(), 0, role);
}

const answerTo = (method, path) =>
	page.waitForResponse(
		(res) =>
			res.request().method() === method &&
			new URL(res.url()).pathname === wsPath(path),
	);

/** Presses the button while a fake server refuses its save as busy. */
async function pressRefused(form, name, path) {
	const at = (url) => url.pathname === wsPath(path);
	const error = `Refused ${name}. Try again.`;
	await page.route(at, (route) =>
		route.request().method() === "PUT"
			? route.fulfill({
					status: 409,
					contentType: "application/json",
					body: JSON.stringify({ error, code: "tasks_busy" }),
				})
			: route.fallback(),
	);
	try {
		await form.getByRole("button", { name, exact: true }).click();
		await page.getByRole("status").filter({ hasText: error }).waitFor();
		// The button has another name until the form took the answer.
		await form.getByRole("button", { name, exact: true }).waitFor();
	} finally {
		await page.unroute(at);
	}
}

async function fillTime(form, hours, minutes) {
	await form.getByLabel("Hours", { exact: true }).fill(hours);
	await form.getByLabel("Minutes", { exact: true }).fill(minutes);
}

/** Sets or changes the member's own time on the Task's page. */
async function estimate(title, [hours, minutes], shown) {
	await openTask(title);
	const name = `${me.displayName}'s estimate`;
	const section = page.getByRole("region", { name: "Estimate", exact: true });
	await section
		.getByRole("button", { name: new RegExp(`^(Set|Change) ${name}$`) })
		.click();
	const form = section.getByRole("form", { name, exact: true });
	await fillTime(form, hours, minutes);
	await form.getByRole("button", { name: "Save", exact: true }).click();
	await form.waitFor({ state: "detached" });
	await section
		.getByRole("listitem")
		.getByText(shown, { exact: true })
		.waitFor();
}

/** Switches what Split counts, after the preview said what comes of it. */
async function switchSource(action, title, [now, next], shown) {
	await openTask("Split");
	await button(action).click();
	const dialog = page.getByRole("dialog", { name: title, exact: true });
	const figures = dialog.locator("dd.font-semibold");
	await figures.first().waitFor();
	assert.deepEqual(await figures.allInnerTexts(), [now, next]);
	await dialog.getByRole("button", { name: "Switch", exact: true }).click();
	await dialog.waitFor({ state: "detached" });
	await page
		.getByRole("region", { name: "Estimate", exact: true })
		.getByText(shown, { exact: true })
		.first()
		.waitFor();
}

/** Turns estimates on or off in Project settings. */
async function setEstimates(on) {
	await button("Project settings").click();
	const dialog = page.getByRole("dialog", { name: "Project settings" });
	const box = dialog.getByRole("checkbox", { name: "Time estimates" });
	assert.equal(await box.isChecked(), !on);
	await box.click();
	// The box follows the saved project.
	await dialog
		.getByRole("checkbox", { name: "Time estimates", checked: on })
		.waitFor();
	await page.keyboard.press("Escape");
	await dialog.waitFor({ state: "detached" });
}

const day = (offset) => {
	const date = new Date();
	date.setDate(date.getDate() + offset);
	const pad = (number) => String(number).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** Creates a sprint from today for a week. Without a name it gets a number. */
async function createSprint(name = "") {
	await button("New sprint").click();
	const dialog = page.getByRole("dialog", { name: "New sprint" });
	await dialog.getByLabel("Name").fill(name);
	await dialog.getByLabel("Start date").fill(day(0));
	await dialog.getByLabel("End date").fill(day(7));
	await dialog.getByRole("button", { name: "Create sprint" }).click();
	await dialog.waitFor({ state: "detached" });
}

before(async () => {
	browser = await chromium.launch();
	const options = {
		viewport: { width: 1280, height: 800 },
		reducedMotion: "reduce",
	};
	context = await browser.newContext(options);
	page = await context.newPage();
	page.setDefaultTimeout(TIMEOUT);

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

	const session = await page.request.get(`${BASE_URL}/api/auth/me`);
	assert.equal(session.status(), 200);
	me = (await session.json()).user;

	project = await call("POST", "/tracker/projects", 201, { name: PROJECT });
	plain = await call("POST", "/tracker/projects", 201, { name: PLAIN });
	await call("PATCH", `/tracker/projects/${project.id}/settings`, 200, {
		version: project.version,
		sprintsEnabled: true,
		timeEstimatesEnabled: true,
	});
	await call("PATCH", `/tracker/projects/${plain.id}/settings`, 200, {
		version: plain.version,
		sprintsEnabled: true,
	});
	for (const title of ["Zero", "Design", "Copy", "Split"])
		await createTask(title);
	await createTask(PLAIN_TASK, plain.id);
	subtask = await call("POST", `/work-items/${tasks.Split.key}/subtasks`, 201, {
		title: "Half",
	});
	const { version } = await call("GET", `/work-items/${subtask.key}`, 200);
	await call("PATCH", `/cards/${subtask.id}`, 200, {
		version,
		assigneeIds: [me.id],
	});

	// One sign-in serves both sessions.
	const second = await browser.newContext({
		...options,
		storageState: await context.storageState(),
	});
	watcher = await second.newPage();
	watcher.setDefaultTimeout(TIMEOUT);
	const stream = watcher.waitForResponse((response) =>
		response.url().endsWith("/events/stream"),
	);
	await watcher.goto(`${BASE_URL}/projects/${project.id}?view=planning`);
	await stream;
	await group(watcher, NONE).waitFor();
	// A load would hide a missing live update.
	watcher.on("framenavigated", () => {
		reloads += 1;
	});
});

after(async () => {
	// Best effort, also after a failed test, and each step on its own.
	const attempt = async (step) => {
		try {
			return await step();
		} catch {
			// A leftover test project is harmless.
			return undefined;
		}
	};
	// A Task with Subtasks cannot be deleted.
	if (subtask) await attempt(() => call("DELETE", `/cards/${subtask.id}`, 204));
	if (project) {
		// A project with a running sprint cannot be deleted.
		const path = `/tracker/projects/${project.id}/sprints`;
		const { sprints } = (await attempt(() => call("GET", path, 200))) ?? {};
		for (const { id, state, version } of sprints ?? [])
			if (state === "running")
				await attempt(() =>
					call("POST", `/tracker/sprints/${id}/end`, 200, {
						version,
						moveTo: null,
					}),
				);
	}
	const mine = [project, plain].filter(Boolean).map(({ id }) => id);
	const items = (await attempt(() => call("GET", "/work-items", 200))) ?? [];
	for (const { id, key, source, projectId } of items)
		if (mine.includes(projectId))
			await attempt(() =>
				source === "board"
					? call("DELETE", `/cards/${id}`, 204)
					: call("DELETE", `/work-items/${key}`, 204),
			);
	for (const id of mine)
		await attempt(() => call("DELETE", `/tracker/projects/${id}`, 204));
	await browser?.close();
});

test("time estimates are made, asked for and read back, live for others", async (t) => {
	await t.test("a project without estimates shows none of it", async () => {
		await navigate(`/projects/${plain.id}?view=planning`);
		await group(page, NONE).getByRole("link", { name: PLAIN_TASK }).waitFor();
		await button("New sprint").waitFor();
		await expectNoEstimates(page);
		await openTask(PLAIN_TASK);
		// The page knows the Task's project now.
		await page.getByText(PLAIN, { exact: true }).first().waitFor();
		await expectNoEstimates(page);
	});

	await t.test("a sprint tells zero from unknown", async () => {
		await openPlanning(NONE);
		await createSprint();
		await group(page, SPRINT).waitFor();
		for (const title of ["Zero", "Design", "Copy", "Split"]) {
			await button(`Move ${tasks[title].key}`).click();
			await page
				.getByRole("menuitem", { name: `Move to ${SPRINT}`, exact: true })
				.click();
			await both((session) => row(session, title).waitFor());
		}
		await bothTotal("Nothing estimated");
		await estimate("Zero", ["0", "0"], "0m");
		await estimate("Split", ["1", ""], "1h");
		await openPlanning();
		await bothTotal("1h, 2 not fully estimated");
		await bothRow("Zero", "0m");
		await bothRow("Design", "Not estimated");
		await bothRow("Split", "1h");
	});

	await t.test("ask, keep a draft private and submit it", async () => {
		await button(`More actions for ${SPRINT}`).click();
		await page
			.getByRole("menuitem", { name: "Ask for estimates", exact: true })
			.click();
		const dialog = page.getByRole("dialog", {
			name: "Ask for estimates",
			exact: true,
		});
		await dialog.getByText("2 estimates missing", { exact: true }).waitFor();
		await dialog.getByRole("button", { name: "Ask", exact: true }).click();
		await dialog.waitFor({ state: "detached" });
		await both(async (session) => {
			await answerForm(session, "Design").waitFor();
			await answerForm(session, "Copy").waitFor();
		});

		const form = answerForm(page, "Design");
		const draft = `/work-items/${tasks.Design.key}/estimate/draft`;
		await fillTime(form, "3", "0");
		// A refused save keeps what was typed (#528).
		const part = `/work-items/${tasks.Design.key}/estimate/people/${me.id}`;
		for (const [name, path] of [
			["Save draft", draft],
			["Submit", part],
		]) {
			await pressRefused(form, name, path);
			assert.equal(await form.getByLabel("Hours").inputValue(), "3", name);
			assert.equal(await form.getByLabel("Minutes").inputValue(), "0", name);
		}
		const saved = answerTo("PUT", draft);
		await form.getByRole("button", { name: "Save draft", exact: true }).click();
		assert.equal((await saved).status(), 200, "saving the draft");
		await page.reload();
		await form.getByText(/^Draft saved\./).waitFor();
		assert.equal(await form.getByLabel("Hours").inputValue(), "3");
		assert.equal(await form.getByLabel("Minutes").inputValue(), "0");
		await bothTotal("1h, 2 not fully estimated");
		await bothRow("Design", "Not estimated");

		await form.getByRole("button", { name: "Submit", exact: true }).click();
		await both((session) =>
			answerForm(session, "Design").waitFor({ state: "detached" }),
		);
		await bothTotal("4h, 1 not fully estimated");
		await bothRow("Design", "3h");
	});

	await t.test("starting warns about who still has to answer", async () => {
		await button(`Start ${SPRINT}`).click();
		const dialog = page.getByRole("dialog", { name: `Start ${SPRINT}?` });
		await dialog
			.getByText(
				`${me.displayName} was asked for estimates in this sprint and still has some to submit.`,
				{ exact: true },
			)
			.waitFor();
		await dialog
			.getByRole("button", { name: "Start anyway", exact: true })
			.click();
		await both((session) =>
			group(session, SPRINT).getByText("Running", { exact: true }).waitFor(),
		);
	});

	await t.test("estimate a Task again", async () => {
		await estimate("Design", ["5", "0"], "5h");
		await openPlanning();
		await bothTotal("6h, 1 not fully estimated");
		await bothRow("Design", "5h");
	});

	await t.test("count the Subtasks of a Task, and back", async () => {
		await switchSource(
			"Count Subtasks instead",
			"Count Subtasks?",
			["1h", "Not estimated"],
			"Adds up its Subtasks.",
		);
		await openPlanning();
		await bothTotal("5h, 2 not fully estimated");
		await bothRow("Split", "Not estimated");
		await switchSource(
			"Count assignees instead",
			"Count assignees?",
			["Not estimated", "1h"],
			"1h",
		);
		await openPlanning();
		await bothTotal("6h, 1 not fully estimated");
		await bothRow("Split", "1h");
	});

	await t.test("turn estimates off and on", async () => {
		const asked = (session) =>
			session.getByRole("region", { name: ASKED, exact: true });
		await both((session) => asked(session).waitFor());
		await setEstimates(false);
		await both(async (session) => {
			await asked(session).waitFor({ state: "detached" });
			await group(session, SPRINT)
				.getByText("6h, 1 not fully estimated", { exact: true })
				.waitFor({ state: "detached" });
			await row(session, "Zero").waitFor();
			await expectNoEstimates(session);
		});
		await openTask("Copy");
		await page.getByText(PROJECT, { exact: true }).first().waitFor();
		await expectNoEstimates(page);

		await openPlanning();
		await setEstimates(true);
		await bothTotal("6h, 1 not fully estimated");
		await bothRow("Zero", "0m");
		await bothRow("Copy", "Not estimated");
		await both(async (session) => {
			await asked(session).waitFor();
			await answerForm(session, "Copy").waitFor();
			await session
				.getByRole("button", {
					name: `More actions for ${SPRINT}`,
					exact: true,
				})
				.click();
			await session
				.getByRole("menuitem", { name: "Ask for estimates", exact: true })
				.waitFor();
			await session.keyboard.press("Escape");
		});
	});

	await t.test("the ended sprint keeps what was estimated", async () => {
		await button(`End sprint: ${SPRINT}`).click();
		const dialog = page.getByRole("dialog", { name: `End ${SPRINT}?` });
		await dialog.getByLabel("Move open tasks to").selectOption({ label: NONE });
		await dialog.getByRole("button", { name: "End sprint" }).click();
		await dialog.waitFor({ state: "detached" });
		await both(async (session) => {
			await openSprintHistory(session);
			const ended = session.getByRole("region", { name: "Ended sprints" });
			await ended
				.getByRole("button", { name: new RegExp(`^${SPRINT}`) })
				.click();
			const list = ended.getByRole("list", { name: `Tasks of ${SPRINT}` });
			await list.waitFor();
			const rows = await list.getByRole("listitem").allInnerTexts();
			const line = (title, text) =>
				`${tasks[title].key} | ${title} | ${text} | Moved to ${NONE}`;
			assert.deepEqual(
				rows.map((text) => text.split(/\s*\n\s*/).join(" | ")).sort(),
				[
					line("Zero", "Estimate 0m"),
					line("Design", "Estimate 3h; later 5h"),
					line("Copy", "Not estimated"),
					line("Split", "Estimate 1h"),
				].sort(),
			);
			const figures = await ended.locator("dl").innerText();
			assert.match(
				figures.replace(/\s+/g, " "),
				/Estimate at the start 4h, 1 not fully estimated Estimate at the end 6h, 1 not fully estimated$/,
			);
		});
		assert.equal(reloads, 0, "the second session never loaded a page again");
	});
});
