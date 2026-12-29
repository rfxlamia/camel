// End-to-end check of #472: a project gets its own copy of the workspace
// columns, its card is still on workspace Tasks and moves there within the
// project's columns, and the project returns to the workspace columns.
//
// Needs a running Camel (client + server) with the seeded demo account able to
// sign in, as the UI screenshots workflow sets up.
// Usage: BASE_URL=http://127.0.0.1:5173 npm run test:e2e:columns

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const USERNAME = process.env.DEMO_USERNAME ?? "demo";
const PASSWORD = process.env.DEMO_PASSWORD ?? "password";
const stamp = Date.now();
const PROJECT_NAME = `E2E columns ${stamp}`;
const TASK = `E2E card ${stamp}`;

let browser;
let context;
let page;
let workspaceId;
let projectId;
let task;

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

/** The column that holds the card, as the project's Board gets it. */
async function storedColumn() {
	const res = await page.request.get(wsApi(`/board?projectId=${projectId}`));
	assert.equal(res.status(), 200);
	const column = (await res.json()).columns.find(({ cards }) =>
		cards.some(({ id }) => id === task.id),
	);
	assert.ok(column, "the card is on the project's Board");
	return column;
}

const openProjectBoard = () =>
	page.goto(`${BASE_URL}/projects/${projectId}?view=board`);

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
	projectId = (await create("/tracker/projects", { name: PROJECT_NAME })).id;
	task = await create("/work-items", { title: TASK, projectId });
});

after(async () => {
	// Cleanup is best effort: a leftover test card or project is harmless.
	if (task) {
		await page.request
			.delete(wsApi(`/cards/${task.id}`), { headers: await csrfHeaders() })
			.catch(ignore);
	}
	if (projectId) {
		await page.request
			.delete(wsApi(`/tracker/projects/${projectId}`), {
				headers: await csrfHeaders(),
			})
			.catch(ignore);
	}
	await browser?.close();
});

test("a project gets its own columns, moves its card and returns", async () => {
	const workspaceColumn = await storedColumn();
	assert.equal(workspaceColumn.projectId, null);

	await openProjectBoard();
	await page.getByRole("button", { name: "Project settings" }).click();
	await page.getByRole("button", { name: "Customize columns" }).click();
	await page.getByText("This project has its own columns.").waitFor();
	await page.keyboard.press("Escape");
	await page.getByText(TASK).first().waitFor();
	const copy = await storedColumn();
	assert.equal(copy.projectId, projectId);
	assert.equal(copy.title, workspaceColumn.title);

	// Workspace Tasks still shows the card, and offers it its own columns.
	await page.goto(`${BASE_URL}/board`);
	await page.getByRole("tab", { name: "List" }).click();
	await page
		.getByRole("button", { name: `More properties for ${task.key}` })
		.click();
	await page.getByRole("button", { name: `Change column for ${TASK}` }).click();
	const target = (
		await (
			await page.request.get(wsApi(`/board?projectId=${projectId}`))
		).json()
	).columns.find(({ id }) => id !== copy.id).title;
	const moved = page.waitForResponse(
		(res) =>
			res.request().method() === "POST" &&
			new URL(res.url()).pathname.endsWith(`/cards/${task.id}/move`),
	);
	await page.getByRole("option", { name: target, exact: true }).click();
	assert.equal((await moved).status(), 200, "the move is saved");
	const after = await storedColumn();
	assert.deepEqual([after.title, after.projectId], [target, projectId]);

	// #606: a filter that only this card matches is not "no match" in the Timeline.
	await page.goto(`${BASE_URL}/board`);
	await page.getByRole("tab", { name: "Timeline", exact: true }).click();
	await page.getByRole("button", { name: /^Filters/ }).click();
	await page
		.getByRole("group", { name: "Filter cards" })
		.getByRole("group", { name: "Project", exact: true })
		.getByRole("button", { name: PROJECT_NAME, exact: true })
		.click();
	await page.keyboard.press("Escape");
	await page
		.getByRole("button", { name: `Remove filter Project: ${PROJECT_NAME}` })
		.waitFor();
	await page
		.getByTestId("board-timeline")
		.getByText(TASK, { exact: true })
		.first()
		.waitFor();
	assert.equal(
		await page.getByText("No cards match these filters.").count(),
		0,
		"the Timeline shows the card, so nothing says that no card matches",
	);

	await openProjectBoard();
	await page.getByRole("button", { name: "Project settings" }).click();
	await page.getByRole("button", { name: "Use workspace columns" }).click();
	const dialog = page.getByRole("dialog", { name: "Use workspace columns?" });
	// One select per column with cards, preselected when exactly one workspace
	// column has the same status category.
	await dialog.getByRole("combobox").first().waitFor();
	await dialog.getByRole("button", { name: "Use workspace columns" }).click();
	await page.getByText("This project uses the workspace's columns.").waitFor();
	const returned = await storedColumn();
	assert.deepEqual([returned.title, returned.projectId], [target, null]);
});
