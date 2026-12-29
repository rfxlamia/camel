// End-to-end check of #564: a member archives a project from its page. Its Task
// leaves the Board and My Work, still opens by its link as read only, and is
// back once the project is. Then a project is deleted with its work kept, and
// another one with its work, which Trash brings back.
//
// Needs the same running Camel as the conversion test, and shares its step in
// the UI screenshots workflow.
// Usage: BASE_URL=http://127.0.0.1:5173 npm run test:e2e:convert

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const USERNAME = process.env.DEMO_USERNAME ?? "demo";
const PASSWORD = process.env.DEMO_PASSWORD ?? "password";
const stamp = Date.now();
const PROJECT_NAME = `E2E archive ${stamp}`;
const TASK = `E2E kept ${stamp}`;
const PHASE = `E2E phase ${stamp}`;
const SECOND_NAME = `E2E trashed ${stamp}`;
const SECOND_TASK = `E2E restored ${stamp}`;

let browser;
let context;
let page;
let workspaceId;
let projectId;
let task;
let columnId;
let secondId;
let secondTask;

const wsApi = (path) => `${BASE_URL}/api/workspaces/${workspaceId}${path}`;
const ignore = () => undefined;

async function csrfHeaders() {
	const cookies = await context.cookies(BASE_URL);
	const token = cookies.find((cookie) => cookie.name === "csrf_token")?.value;
	return token ? { "X-CSRF-Token": decodeURIComponent(token) } : {};
}

async function create(path, data) {
	const res = await page.request.post(wsApi(path), {
		headers: await csrfHeaders(),
		data,
	});
	assert.equal(res.status(), 201, `creating through ${path} should succeed`);
	return res.json();
}

const dialog = (name) => page.getByRole("dialog", { name, exact: true });

before(async () => {
	browser = await chromium.launch();
	context = await browser.newContext({
		viewport: { width: 1280, height: 800 },
	});
	page = await context.newPage();
	await page.goto(`${BASE_URL}/login`);
	await page.getByPlaceholder("Username").fill(USERNAME);
	await page.getByPlaceholder("Password").fill(PASSWORD);
	await page.getByRole("button", { name: "Sign in", exact: true }).click();
	await page.waitForURL((url) => url.pathname.startsWith("/board"), {
		timeout: 30_000,
	});
	await page.getByRole("navigation", { name: "Main" }).first().waitFor();
	const saved = await page.evaluate(() =>
		localStorage.getItem("activeWorkspaceId"),
	);
	if (saved && /^\d+$/.test(saved)) workspaceId = Number(saved);
	else {
		const res = await page.request.get(`${BASE_URL}/api/workspaces`);
		workspaceId = (await res.json()).workspaces[0].id;
	}
	const me = await page.request.get(`${BASE_URL}/api/auth/me`);
	const userId = (await me.json()).user.id;
	const board = await (await page.request.get(wsApi("/board"))).json();
	columnId = board.columns.find((column) => !column.isDone).id;
	projectId = (await create("/tracker/projects", { name: PROJECT_NAME })).id;
	task = await create("/cards", {
		columnId,
		title: TASK,
		projectId,
		assigneeIds: [userId],
	});
});

after(async () => {
	// Cleanup is best effort: a leftover test card or project is harmless.
	const headers = await csrfHeaders();
	if (projectId) {
		await page.request
			.post(wsApi(`/tracker/projects/${projectId}/unarchive`), { headers })
			.catch(ignore);
	}
	for (const card of [task, secondTask]) {
		if (!card) continue;
		await page.request
			.delete(wsApi(`/cards/${card.id}`), { headers })
			.catch(ignore);
	}
	for (const id of [projectId, secondId]) {
		if (!id) continue;
		await page.request
			.delete(wsApi(`/tracker/projects/${id}`), { headers })
			.catch(ignore);
	}
	await browser?.close();
});

const shownOnBoard = () =>
	page.getByRole("main").getByText(TASK, { exact: true }).first();

async function openBoard() {
	await page.goto(`${BASE_URL}/board`);
	await page.getByRole("navigation", { name: "Main" }).first().waitFor();
}

test("an archived project takes its Task off the Board and My Work", async () => {
	await openBoard();
	await shownOnBoard().waitFor();

	await page.goto(`${BASE_URL}/projects/${projectId}`);
	await page.getByRole("button", { name: "Archive project" }).click();
	const ask = dialog(`Archive ${PROJECT_NAME}?`);
	await ask.getByRole("button", { name: "Archive", exact: true }).click();
	await page.waitForURL((url) => url.pathname === "/projects");
	await page.getByText(`${PROJECT_NAME} is archived.`).waitFor();

	const board = await (await page.request.get(wsApi("/board"))).json();
	assert.ok(!JSON.stringify(board).includes(TASK), "not in the Board's answer");
	const mine = await page.request.get(`${BASE_URL}/api/my-work?scope=all`);
	assert.equal(mine.status(), 200);
	assert.ok(!(await mine.text()).includes(TASK), "not in My Work");
	await openBoard();
	await page.getByRole("main").locator("h2, h3").first().waitFor();
	assert.equal(await shownOnBoard().count(), 0);
});

test("the Task opens by its link, read only, until the project is back", async () => {
	await page.goto(`${BASE_URL}/tracker/${task.key}`);
	await page.getByText(`${PROJECT_NAME} is archived`).waitFor();
	const title = page.getByRole("textbox", { name: "Title" });
	assert.equal(await title.inputValue(), TASK);
	assert.equal(await title.getAttribute("readonly"), "");
	const refused = await page.request.patch(wsApi(`/cards/${task.id}`), {
		headers: await csrfHeaders(),
		data: { title: "Changed", version: task.version },
	});
	assert.equal((await refused.json()).code, "project_archived");

	await page.goto(`${BASE_URL}/projects`);
	await page.getByRole("button", { name: "Archived", exact: true }).click();
	await page
		.getByRole("button", { name: `Bring back ${PROJECT_NAME}` })
		.click();
	await page.getByText(`${PROJECT_NAME} is back.`).waitFor();
	await openBoard();
	await shownOnBoard().waitFor();
});

async function openDeleteDialog(id) {
	await page.goto(`${BASE_URL}/projects/${id}`);
	await page.getByRole("button", { name: "Delete project" }).click();
	return dialog("Confirm delete project");
}

const openTask = async (key) => page.request.get(wsApi(`/work-items/${key}`));

test("deleting a project shows what its Task loses and keeps it", async () => {
	await create(`/tracker/projects/${projectId}/phases`, { name: PHASE });
	const ask = await openDeleteDialog(projectId);
	await ask.getByText("It has 1 Task.").waitFor();
	const keep = ask.getByRole("radio", { name: /^Keep the Tasks/ });
	assert.ok(await keep.isChecked(), "keeping is the first choice");
	await ask
		.getByRole("region", { name: "What the kept Tasks lose" })
		.getByText(PHASE)
		.waitFor();
	await ask.getByRole("button", { name: "Delete project" }).click();
	await page.waitForURL((url) => url.pathname === "/projects");
	await page.getByText(`${PROJECT_NAME} is in Trash for 30 days.`).waitFor();

	const kept = await openTask(task.key);
	assert.equal(kept.status(), 200);
	assert.equal((await kept.json()).projectId, null);
	await openBoard();
	await shownOnBoard().waitFor();
});

test("Trash brings a project back with the work deleted with it", async () => {
	secondId = (await create("/tracker/projects", { name: SECOND_NAME })).id;
	secondTask = await create("/cards", {
		columnId,
		title: SECOND_TASK,
		projectId: secondId,
	});
	const ask = await openDeleteDialog(secondId);
	await ask.getByRole("radio", { name: /to Trash/ }).check();
	const confirm = ask.getByRole("button", { name: "Move to Trash" });
	assert.ok(await confirm.isDisabled(), "one more confirmation is needed");
	// #604: the keyboard stays in the dialog while that button is disabled.
	for (const key of ["Shift+Tab", "Tab"]) {
		for (let press = 0; press < 5; press++) {
			await page.keyboard.press(key);
			assert.ok(
				await ask.evaluate((el) => el.contains(document.activeElement)),
				`${key} ${press + 1} stays in the dialog`,
			);
		}
	}
	await ask
		.getByRole("checkbox", { name: "Yes, move 1 Task to Trash too" })
		.check();
	await confirm.click();
	await page.waitForURL((url) => url.pathname === "/projects");
	assert.equal((await openTask(secondTask.key)).status(), 404);

	await page.getByRole("button", { name: "Trash", exact: true }).click();
	const trash = dialog("Trash");
	await trash.getByRole("button", { name: `Restore ${SECOND_NAME}` }).click();
	await trash.getByText(`${SECOND_NAME} was restored with 1 item.`).waitFor();
	const back = await openTask(secondTask.key);
	assert.equal(back.status(), 200);
	assert.equal((await back.json()).projectId, secondId);
	await page.goto(`${BASE_URL}/projects/${secondId}?view=list`);
	await page.getByRole("main").getByText(SECOND_TASK).first().waitFor();
});
