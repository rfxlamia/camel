// End-to-end check of #409: a project's sprints are planned, started, changed,
// ended with carry-over and read back. A second session of the same account
// keeps Planning open and must follow without a reload, and a project without
// sprint planning shows nothing of it.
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
const PROJECT = `E2E sprints ${stamp}`;
const PLAIN = `E2E no sprints ${stamp}`;
const PLAIN_TASK = `Plain work ${stamp}`;
const [ONE, TWO, THREE] = ["Sprint 1", "Sprint 2", "Sprint 3"];
const NONE = "No sprint";
const ALL_GROUPS = [ONE, TWO, "Payments", THREE, "Scratch", "Draft", NONE];

let browser;
let context;
/** The member who does the work. */
let page;
/** The same member elsewhere, with Planning open the whole time. */
let watcher;
let workspaceId;
let project;
let plain;
/** The Tasks made here, by title at that time. */
const tasks = {};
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
	tasks[title] = await call("POST", "/work-items", 201, { title, projectId });
}

/** Changes a Task's title or deletes it, as its own page or the Board would. */
async function rename({ id, key }, title) {
	const { version } = await call("GET", `/work-items/${key}`, 200);
	await call("PATCH", `/cards/${id}`, 200, { version, title });
}
const deleteTask = ({ id }) => call("DELETE", `/cards/${id}`, 204);

/** Moves inside the app, without a page load. */
async function navigate(path) {
	await page.evaluate((to) => {
		history.pushState({}, "", to);
		dispatchEvent(new PopStateEvent("popstate"));
	}, path);
}
const openPlanning = async () => {
	await navigate(`/projects/${project.id}?view=planning`);
	await group(page, NONE).waitFor();
};
const pickView = (name) =>
	page
		.getByRole("group", { name: "View" })
		.getByRole("button", { name, exact: true })
		.click();

const button = (name) => page.getByRole("button", { name, exact: true });
/** Chooses an entry of a sprint's menu. */
async function act(sprint, name) {
	await button(`More actions for ${sprint}`).click();
	await page.getByRole("menuitem", { name, exact: true }).click();
}
const group = (session, name) =>
	session.getByRole("region", { name, exact: true });

/** The name of what has the focus; the whole page's text when nothing has. */
const focused = (session) =>
	session.evaluate(() => {
		const { activeElement } = document;
		return (
			activeElement.getAttribute("aria-label") ??
			activeElement.textContent.trim()
		);
	});

/** The groups a session shows on Planning, with their Tasks' titles in order. */
const planning = (session) =>
	session.evaluate((names) => {
		const shown = {};
		for (const name of names) {
			const region = document.querySelector(`section[aria-label="${name}"]`);
			if (!region) continue;
			shown[name] = [...region.querySelectorAll("li a")].map(
				(link) => link.querySelector("[data-task-title]")?.textContent,
			);
		}
		return shown;
	}, ALL_GROUPS);

/** Waits until both sessions show exactly these groups; nobody reloads. */
async function bothShow(expected) {
	const text = JSON.stringify(expected);
	for (const [who, session] of [
		["the first session", page],
		["the second session", watcher],
	]) {
		const end = Date.now() + TIMEOUT;
		let shown;
		do {
			shown = await planning(session);
			if (JSON.stringify(shown) === text) break;
			await session.waitForTimeout(100);
		} while (Date.now() < end);
		assert.equal(JSON.stringify(shown), text, `Planning in ${who}`);
	}
}

/** What both sessions say about one Task or sprint. */
async function bothSay(name, text) {
	for (const session of [page, watcher])
		await group(session, name).getByText(text).first().waitFor();
}

/** Opens the running sprint's figures; they start closed. */
async function showProgress() {
	for (const session of [page, watcher]) {
		const toggle = session.getByRole("button", { name: "Sprint progress" });
		if ((await toggle.getAttribute("aria-expanded")) === "false")
			await toggle.click();
	}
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

async function renameSprint(from, to) {
	await act(from, "Edit");
	const dialog = page.getByRole("dialog", { name: `Edit ${from}` });
	await dialog.getByLabel("Name").fill(to);
	await dialog.getByRole("button", { name: "Save changes" }).click();
	await dialog.waitFor({ state: "detached" });
}

/** Uses the menu of a Task on Planning. */
async function choose(title, label) {
	const { key } = tasks[title];
	await button(`Move ${key}`).click();
	await page.getByRole("menuitem", { name: label, exact: true }).click();
}

/** Finishes a Task on its own page, then goes back to Planning. */
async function finish(title) {
	const { key } = tasks[title];
	await navigate(`/tracker/${key}`);
	await page.waitForFunction(
		(shown) => document.querySelector("#tracker-title")?.value === shown,
		title,
	);
	await button("Backlog").click();
	const saved = page.waitForResponse(
		(res) =>
			res.request().method() === "PATCH" &&
			new URL(res.url()).pathname === wsPath(`/work-items/${key}`),
	);
	await page.getByRole("option", { name: /^Done/ }).click();
	assert.equal((await saved).status(), 200, `finishing ${title}`);
	await openPlanning();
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

/** Ends the running sprint; its open Tasks go to another one. */
async function endSprint(name, summary, destination) {
	await button(`End sprint: ${name}`).click();
	const dialog = page.getByRole("dialog", { name: `End ${name}?` });
	await dialog.getByText(summary, { exact: true }).waitFor();
	await dialog
		.getByLabel("Move open tasks to")
		.selectOption({ label: destination });
	await dialog.getByRole("button", { name: "End sprint" }).click();
	await dialog.waitFor({ state: "detached" });
	for (const session of [page, watcher]) {
		await openSprintHistory(session);
		await session
			.getByRole("region", { name: "Ended sprints" })
			.getByRole("button", { name: new RegExp(`^${name}`) })
			.waitFor();
	}
}

/** An ended sprint's Tasks as its history lists them. */
async function readHistory(name) {
	await openSprintHistory(page);
	const entry = page
		.getByRole("region", { name: "Ended sprints" })
		.getByRole("button", { name: new RegExp(`^${name}`) });
	if ((await entry.getAttribute("aria-expanded")) === "false")
		await entry.click();
	const list = page.getByRole("list", { name: `Tasks of ${name}` });
	await list.waitFor();
	const rows = await list.getByRole("listitem").allInnerTexts();
	return rows.map((row) => row.split(/\s*\n\s*/).join(" | "));
}

/** Turns sprint planning on or off in Project settings. */
async function setSprintPlanning(on) {
	await button("Project settings").click();
	const dialog = page.getByRole("dialog", { name: "Project settings" });
	const box = dialog.getByRole("checkbox", { name: "Sprint planning" });
	assert.equal(await box.isChecked(), !on);
	await box.click();
	// The box follows the saved project.
	await dialog
		.getByRole("checkbox", { name: "Sprint planning", checked: on })
		.waitFor();
	await page.keyboard.press("Escape");
	await dialog.waitFor({ state: "detached" });
}

const sprintFilter = () => page.getByLabel("Filter by sprint");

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

	plain = await call("POST", "/tracker/projects", 201, { name: PLAIN });
	project = await call("POST", "/tracker/projects", 201, { name: PROJECT });
	await call("PATCH", `/tracker/projects/${project.id}/settings`, 200, {
		version: project.version,
		sprintsEnabled: true,
	});
	for (const title of ["Login", "Invoice", "Export", "Refund", "Search"])
		await createTask(title);
	await createTask(PLAIN_TASK, plain.id);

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

test("sprints are planned, run, ended and read back, live for others", async (t) => {
	/** The histories as they read right after each sprint ended. */
	const histories = {};

	await t.test("plan sprints and put Tasks into them", async () => {
		await openPlanning();
		const open = ["Login", "Invoice", "Export", "Refund", "Search"];
		await bothShow({ [NONE]: open });
		for (let i = 0; i < 3; i++) {
			await createSprint();
			await group(page, [ONE, TWO, THREE][i]).waitFor();
		}
		await bothShow({ [ONE]: [], [TWO]: [], [THREE]: [], [NONE]: open });

		for (const title of ["Login", "Invoice", "Export"])
			await choose(title, `Move to ${ONE}`);
		await choose("Refund", `Move to ${TWO}`);
		await bothShow({
			[ONE]: ["Login", "Invoice", "Export"],
			[TWO]: ["Refund"],
			[THREE]: [],
			[NONE]: ["Search"],
		});
		await choose("Export", "Move up");
		await bothShow({
			[ONE]: ["Login", "Export", "Invoice"],
			[TWO]: ["Refund"],
			[THREE]: [],
			[NONE]: ["Search"],
		});
	});

	await t.test("edit and delete a planned sprint", async () => {
		const rest = {
			[ONE]: ["Login", "Export", "Invoice"],
			[TWO]: ["Refund"],
			[THREE]: [],
		};
		await createSprint("Draft");
		await bothShow({ ...rest, Draft: [], [NONE]: ["Search"] });
		await renameSprint("Draft", "Scratch");
		await bothShow({ ...rest, Scratch: [], [NONE]: ["Search"] });
		await act("Scratch", "Delete");
		await page
			.getByRole("dialog", { name: "Delete Scratch" })
			.getByRole("button", { name: "Delete", exact: true })
			.click();
		await bothShow({ ...rest, [NONE]: ["Search"] });
	});

	await t.test("start the first sprint and change its scope", async () => {
		await button(`Start ${ONE}`).click();
		await bothSay(ONE, "Running");
		assert.equal(await button(`Start ${TWO}`).count(), 0, "one runs at a time");

		await choose("Search", `Move to ${ONE}`);
		await createTask("Mistake");
		await group(page, NONE).getByText("Mistake").waitFor();
		await choose("Mistake", `Move to ${ONE}`);
		await bothShow({
			[ONE]: ["Login", "Export", "Invoice", "Search", "Mistake"],
			[TWO]: ["Refund"],
			[THREE]: [],
			[NONE]: [],
		});
		await choose("Search", `Move to ${NONE}`);
		await rename(tasks.Export, "Export files");
		tasks["Export files"] = tasks.Export;
		await deleteTask(tasks.Mistake);
		await bothShow({
			[ONE]: ["Login", "Export files", "Invoice"],
			[TWO]: ["Refund"],
			[THREE]: [],
			[NONE]: ["Search"],
		});
		// #411: the running sprint's report follows along.
		await showProgress();
		for (const text of [
			"On track",
			"8 days left",
			"0 of 3 tasks done",
			"Committed at start: 3 tasks · 0 done",
		])
			await bothSay(ONE, text);
	});

	await t.test("finish two Tasks and end it with carry-over", async () => {
		await finish("Login");
		await finish("Invoice");
		for (const session of [page, watcher])
			await group(session, ONE)
				.getByRole("link", { name: /Done.*Invoice/ })
				.waitFor();
		await showProgress();
		await bothSay(ONE, "2 of 3 tasks done");
		await bothSay(ONE, "Committed at start: 3 tasks · 2 done");
		await endSprint(ONE, "2 completed, 0 canceled, 1 open.", TWO);
		await bothShow({
			[TWO]: ["Refund", "Export files"],
			[THREE]: [],
			[NONE]: ["Search"],
		});
		histories[ONE] = await readHistory(ONE);
		const { Login, Invoice, Export, Search, Mistake } = tasks;
		assert.deepEqual(
			[...histories[ONE]].sort(),
			[
				`${Login.key} | Login | Completed`,
				`${Invoice.key} | Invoice | Completed`,
				`${Export.key} | Export files | Moved to ${TWO}`,
				`${Search.key} | Search | Added later | Removed`,
				`${Mistake.key} | Mistake | Added later | Removed`,
			].sort(),
		);
	});

	await t.test("end the second sprint early", async () => {
		await button(`Start ${TWO}`).click();
		await bothSay(TWO, "Running");
		await finish("Refund");
		await endSprint(TWO, "1 completed, 0 canceled, 1 open.", THREE);
		await bothShow({ [THREE]: ["Export files"], [NONE]: ["Search"] });
		histories[TWO] = await readHistory(TWO);
		assert.deepEqual(
			[...histories[TWO]].sort(),
			[
				`${tasks.Refund.key} | Refund | Completed`,
				`${tasks.Export.key} | Export files | Moved to ${THREE}`,
			].sort(),
		);
	});

	await t.test("a reader elsewhere sees one end date (#576)", async () => {
		const path = `/tracker/projects/${project.id}/sprints`;
		const { sprints } = await call("GET", path, 200);
		const { endedAt, timeZone } = sprints.find(({ name }) => name === ONE);
		const dayIn = (zone) =>
			new Date(endedAt).toLocaleDateString("en-CA", { timeZone: zone });
		// UTC+14 or UTC-12: one of them always has another day.
		const reader = ["Pacific/Kiritimati", "Etc/GMT+12"].find(
			(zone) => dayIn(zone) !== dayIn(timeZone),
		);
		// The session signed in already, so this costs no sign-in.
		const elsewhere = await browser.newContext({
			viewport: { width: 1280, height: 800 },
			reducedMotion: "reduce",
			storageState: await context.storageState(),
			timezoneId: reader,
		});
		try {
			const session = await elsewhere.newPage();
			session.setDefaultTimeout(TIMEOUT);
			await session.goto(`${BASE_URL}/projects/${project.id}?view=planning`);
			await openSprintHistory(session);
			const ended = session.getByRole("region", { name: "Ended sprints" });
			const card = await ended
				.getByRole("button", { name: new RegExp(`^${ONE}`) })
				.innerText();
			const trend = await ended
				.getByRole("row", { name: new RegExp(`^${ONE}`) })
				.getByRole("cell")
				.first()
				.innerText();
			// "24 Dec 2026" on the card, "24 Dec" in the trends.
			const shown = /Ended (\d+ \w{3})/.exec(card)?.[1];
			assert.equal(shown, /^\d+ \w{3}/.exec(trend)?.[0]);
			assert.equal(
				Number.parseInt(shown, 10),
				Number(dayIn(timeZone).slice(8)),
			);
		} finally {
			await elsewhere.close();
		}
	});

	await t.test("editing and deleting finished Tasks keeps both", async () => {
		await rename(tasks.Login, "Sign-in, reworked");
		await rename(tasks.Refund, "Refund, reworked");
		await deleteTask(tasks.Invoice);
		// The page keeps a history it has read, so read them anew.
		await page.reload();
		for (const name of [ONE, TWO])
			assert.deepEqual(await readHistory(name), histories[name], name);
	});

	await t.test("turn sprint planning off and on", async () => {
		await pickView("Timeline");
		await sprintFilter().waitFor();
		await pickView("Planning");
		// #622: the change takes the focused link away in the second session.
		await group(watcher, NONE).getByRole("link").first().focus();
		await setSprintPlanning(false);
		await bothShow({});
		assert.equal(await focused(watcher), "Open tasks");
		for (const session of [page, watcher]) {
			await openSprintHistory(session);
			await session.getByRole("region", { name: "Ended sprints" }).waitFor();
		}
		assert.equal(await button("New sprint").count(), 0);
		assert.deepEqual(await readHistory(ONE), histories[ONE]);
		await pickView("Timeline");
		// Planning shows the title too, and stays for a moment after the click.
		await group(page, "Open tasks").waitFor({ state: "detached" });
		await page.getByText("Export files", { exact: true }).waitFor();
		assert.equal(await sprintFilter().count(), 0);

		await pickView("Planning");
		await group(watcher, "Open tasks").getByRole("link").first().focus();
		await setSprintPlanning(true);
		await bothShow({ [THREE]: ["Export files"], [NONE]: ["Search"] });
		assert.equal(await focused(watcher), "Project settings");
		assert.equal(reloads, 0, "the second session never loaded a page again");
	});

	await t.test(
		"a project without sprint planning shows none of it",
		async () => {
			await navigate(`/projects/${plain.id}?view=planning`);
			await page.getByRole("heading", { level: 1, name: PLAIN }).waitFor();
			await page.getByRole("region", { name: "Open tasks" }).waitFor();
			assert.deepEqual(await planning(page), {});
			assert.equal(await button("New sprint").count(), 0);
			// Closed history is in the page too, so this finds it either way.
			for (const text of ["Ended sprints", /^Sprint history/])
				assert.equal(await page.getByText(text).count(), 0);
			for (const view of ["Timeline", "Board"]) {
				await pickView(view);
				await page.getByText(PLAIN_TASK, { exact: true }).first().waitFor();
				assert.equal(await sprintFilter().count(), 0, view);
			}
			const field = page.getByRole("button", { name: /^Sprint(:|$)/ });
			await navigate(`/tracker/${tasks.Export.key}`);
			await field.waitFor();
			await navigate(`/tracker/${tasks[PLAIN_TASK].key}`);
			await page.waitForFunction(
				(shown) => document.querySelector("#tracker-title")?.value === shown,
				PLAIN_TASK,
			);
			assert.equal(await field.count(), 0);
		},
	);
});
