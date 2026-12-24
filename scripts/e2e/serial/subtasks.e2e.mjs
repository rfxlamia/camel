// End-to-end check of #476: Subtasks of a Task are added, shown in List and on
// the Board, finished in My Work and on their own page; the Task is refused
// while one is open and offered after the last; reopening one asks about its
// Done Task and Epic first.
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
const PROJECT = `E2E subtasks ${stamp}`;
const EPIC = `Look and feel ${stamp}`;
const TASK = `Dark mode ${stamp}`;
const PALETTE = `Pick the palette ${stamp}`;
const CONTRAST = `Check contrast ${stamp}`;

let browser;
let context;
let page;
let workspaceId;
let project;
let epic;
let task;
/** By title, once they exist. */
const subtasks = {};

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

const listSubtasks = async () =>
	(await call("GET", `/work-items/${task.key}/subtasks`, 200)).subtasks;

/** The stored status category of a Task or Subtask. */
const categoryOf = async (key) =>
	(await call("GET", `/work-items/${key}`, 200)).status.category;
const epicState = async () =>
	(await call("GET", `/tracker/projects/${project.id}/epics`, 200)).epics.find(
		({ id }) => id === epic.id,
	).state;

/** Moves inside the app, without a page load. */
async function navigate(path) {
	await page.evaluate((to) => {
		history.pushState({}, "", to);
		dispatchEvent(new PopStateEvent("popstate"));
	}, path);
}

const pickView = (name) =>
	page
		.getByRole("group", { name: "View" })
		.getByRole("button", { name, exact: true })
		.click();

const dialog = (name) => page.getByRole("dialog", { name, exact: true });

const answerTo = (method, path) =>
	page.waitForResponse(
		(res) =>
			res.request().method() === method &&
			new URL(res.url()).pathname === wsPath(path),
	);

/** Opens an item's own page and waits until it shows that item. */
async function openItem({ key, title }) {
	await navigate(`/tracker/${key}`);
	await page.waitForFunction(
		(shown) => document.querySelector("#tracker-title")?.value === shown,
		title,
	);
}

/** Picks a status on the open detail page; returns the server's answer. */
async function chooseStatus({ key }, from, to) {
	await page.getByRole("button", { name: from, exact: true }).click();
	const answer = answerTo("PATCH", `/work-items/${key}`);
	await page.getByRole("option", { name: new RegExp(`^${to}`) }).click();
	return answer;
}

async function expectRefusal(from, message) {
	await openItem(task);
	assert.equal((await chooseStatus(task, from, "Done")).status(), 409);
	await page.getByRole("status").filter({ hasText: message }).waitFor();
	assert.equal(await categoryOf(task.key), "backlog");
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
	epic = await call("POST", `/tracker/projects/${project.id}/epics`, 201, {
		title: EPIC,
	});
	const { columns } = await call("GET", "/board", 200);
	const card = await call("POST", "/cards", 201, {
		title: TASK,
		columnId: columns.find(({ statusRole }) => statusRole === "backlog").id,
		projectId: project.id,
		epicId: epic.id,
	});
	task = { id: card.id, key: card.key, title: TASK };
});

after(async () => {
	// Best effort, also after a failed test: each step on its own, and the
	// Subtasks first, because a Task that has some cannot be deleted.
	const attempt = async (step) => {
		try {
			return await step();
		} catch {
			// A leftover test project is harmless.
			return undefined;
		}
	};
	if (task) {
		for (const { id } of (await attempt(listSubtasks)) ?? [])
			await attempt(() => call("DELETE", `/cards/${id}`, 204));
		await attempt(() => call("DELETE", `/cards/${task.id}`, 204));
	}
	if (project)
		await attempt(() => call("DELETE", `/tracker/projects/${project.id}`, 204));
	await browser?.close();
});

test("a Task's Subtasks are planned, finished and reopened", async (t) => {
	await t.test("add Subtasks from the project and expand them", async () => {
		await page.goto(`${BASE_URL}/projects/${project.id}?view=list`);
		await pickView("List");
		const row = page.getByTestId(`tracker-row-${task.key}`);
		await row.getByRole("link", { name: TASK }).click();
		const field = page.getByRole("textbox", { name: "Add a Subtask" });
		for (const title of [PALETTE, CONTRAST]) {
			await field.fill(title);
			await field.press("Enter");
			await page.getByRole("link", { name: title }).waitFor();
		}
		for (const { id, key, title } of await listSubtasks())
			subtasks[title] = { id, key, title };
		assert.deepEqual(Object.keys(subtasks), [PALETTE, CONTRAST]);

		await navigate(`/projects/${project.id}`);
		await pickView("List");
		assert.equal(await page.getByText(PALETTE).count(), 0, "starts collapsed");
		await row
			.getByRole("button", { name: `Subtasks of ${task.key}: 0 of 2 done` })
			.click();
		for (const title of [PALETTE, CONTRAST])
			await page.getByRole("link", { name: title }).waitFor();
	});

	await t.test("show them on the Board without counting them", async () => {
		await pickView("Board");
		const backlog = page.getByRole("region", { name: "Backlog" });
		await backlog.getByText(TASK, { exact: true }).waitFor();
		const cards = backlog.getByText(`Subtask of ${task.key}`);
		assert.equal(await cards.count(), 0, "hidden until asked for");
		const inColumn = () =>
			backlog.getByRole("heading").locator("..").innerText();
		const toggle = page.getByRole("button", { name: "Show subtasks" });
		const showsBoth = async () => {
			for (const title of [PALETTE, CONTRAST])
				await backlog.getByText(title, { exact: true }).waitFor();
			assert.equal(await cards.count(), 2);
		};
		const projectCount = await inColumn();
		await toggle.click();
		await showsBoth();
		assert.equal(await inColumn(), projectCount);

		// The workspace's Board keeps the setting and has totals of its own.
		await navigate("/board");
		const totals = page.getByRole("group", { name: "Board statistics" });
		await totals.waitFor();
		await showsBoth();
		const counts = async () => [await inColumn(), await totals.innerText()];
		const shown = await counts();
		await toggle.click();
		await cards.first().waitFor({ state: "detached" });
		assert.deepEqual(await counts(), shown);
	});

	await t.test("finish an assigned Subtask in My Work", async () => {
		await expectRefusal("Backlog", "2 Subtasks are still open.");

		await openItem(subtasks[PALETTE]);
		await page.getByRole("button", { name: "Assignee", exact: true }).click();
		const assigned = answerTo("PATCH", `/cards/${subtasks[PALETTE].id}`);
		await page.getByRole("option", { name: /Demo/ }).click();
		assert.equal((await assigned).status(), 200, "assigning it succeeds");

		await navigate("/my-work");
		const row = page.locator(
			`li[data-work-item-key="${subtasks[PALETTE].key}"]`,
		);
		await row.getByText(`Subtask of ${task.key}`).first().waitFor();
		await row.getByRole("button", { name: "Change status" }).click();
		// The client reads the Task before it would offer to complete it.
		const looked = answerTo("GET", `/work-items/${task.key}`);
		await page
			.getByRole("menu", { name: "Change status" })
			.getByRole("menuitemradio", { name: "Done" })
			.click();
		await looked;
		await row.waitFor({ state: "detached" });
		assert.equal(await page.getByRole("dialog").count(), 0, "no offer yet");
		assert.equal(await categoryOf(subtasks[PALETTE].key), "completed");
	});

	await t.test("complete the Task after its last Subtask", async () => {
		await expectRefusal("Backlog", "1 Subtask is still open.");

		await openItem(subtasks[CONTRAST]);
		const closed = await chooseStatus(subtasks[CONTRAST], "Backlog", "Done");
		assert.equal(closed.status(), 200);
		const offer = dialog(`Complete ${task.key}?`);
		await offer.getByText(TASK).waitFor();
		assert.equal(await categoryOf(task.key), "backlog", "only offered");
		const completed = answerTo("PATCH", `/work-items/${task.key}`);
		await offer.getByRole("button", { name: "Complete task" }).click();
		assert.equal((await completed).status(), 200);
		assert.equal(await categoryOf(task.key), "completed");

		await navigate(`/projects/${project.id}?view=planning`);
		const saved = answerTo("PATCH", `/tracker/epics/${epic.id}`);
		await page
			.getByLabel(`State of ${epic.key}`, { exact: true })
			.selectOption("done");
		assert.equal((await saved).status(), 200, "completing the Epic succeeds");
	});

	await t.test("reopen a Subtask with its Task and Epic", async () => {
		const subtask = subtasks[CONTRAST];
		const stored = async () => [
			await categoryOf(subtask.key),
			await categoryOf(task.key),
			await epicState(),
		];
		const question = dialog("Reopen completed work?");
		// Not In Progress: the Task needs the room in that column.
		const ask = async () => {
			assert.equal((await chooseStatus(subtask, "Done", "Todo")).status(), 409);
			await question.waitFor();
			assert.deepEqual(await question.getByRole("listitem").allInnerTexts(), [
				`Task ${task.key} ${TASK}`,
				`Epic ${epic.key} ${EPIC}`,
			]);
		};

		await openItem(subtask);
		await ask();
		await question.getByRole("button", { name: "Cancel" }).click();
		await question.waitFor({ state: "detached" });
		assert.deepEqual(await stored(), ["completed", "completed", "done"]);

		await ask();
		const reopened = answerTo("PATCH", `/work-items/${subtask.key}`);
		await question.getByRole("button", { name: "Reopen and continue" }).click();
		const answer = await reopened;
		assert.equal(answer.status(), 200, await answer.text());
		assert.deepEqual(await stored(), ["backlog", "started", "in_progress"]);
	});
});
