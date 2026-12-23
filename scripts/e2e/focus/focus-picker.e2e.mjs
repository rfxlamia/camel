// End-to-end check of #363: Focus is a sidebar page. With no live session,
// /focus shows a task picker (your assigned tasks, plus search over the
// workspace). Picking a task opens focus in the ready state, and the timer
// starts only on Start. During a session the Focus link shows it is active,
// and "Choose another task" switches through the "Switch focus?" dialog.
// Opened from a Board card, that dialog keeps the card panel on Escape (#486)
// and still works when the live session ended in another tab (#487).
//
// Needs a running Camel (client + server) started with FOCUS_MODE_ENABLED=true
// and the seeded demo account able to sign in, as the UI screenshots workflow
// sets up. It lives in its own folder so CI can run it after a fresh login
// rate-limit reset.
// Usage: BASE_URL=http://127.0.0.1:5173 npm run test:e2e:focus

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const USERNAME = process.env.DEMO_USERNAME ?? "demo";
const PASSWORD = process.env.DEMO_PASSWORD ?? "password";

const STAMP = Date.now();
// Neither title is a substring of the other, so name matches stay unambiguous.
const ASSIGNED_TITLE = `E2E focus alpha ${STAMP}`;
const UNASSIGNED_TITLE = `E2E focus bravo ${STAMP}`;

let browser;
let context;
let page;
let workspaceId;
let assignedId;
let unassignedId;

async function csrfHeaders() {
	const cookies = await context.cookies(BASE_URL);
	const token = cookies.find((cookie) => cookie.name === "csrf_token")?.value;
	return token ? { "X-CSRF-Token": decodeURIComponent(token) } : {};
}

const wsApi = (path) => `${BASE_URL}/api/workspaces/${workspaceId}${path}`;

async function pickWorkspace() {
	const saved = await page.evaluate(() =>
		localStorage.getItem("activeWorkspaceId"),
	);
	if (saved && /^\d+$/.test(saved)) return Number(saved);
	const res = await page.request.get(`${BASE_URL}/api/workspaces`);
	assert.equal(res.status(), 200);
	const { workspaces } = await res.json();
	return workspaces[0].id;
}

/** The signed-in user's live focus session in this workspace, or null. */
async function currentSession() {
	const res = await page.request.get(wsApi("/focus-session"));
	assert.equal(res.status(), 200);
	return (await res.json()).session;
}

async function finishSession() {
	const session = await currentSession();
	if (!session) return;
	await page.request.patch(wsApi("/focus-session"), {
		headers: await csrfHeaders(),
		data: { action: "finish", version: session.version, sessionId: session.id },
	});
}

async function waitForSession(check, message) {
	const deadline = Date.now() + 15_000;
	let session = null;
	while (Date.now() < deadline) {
		session = await currentSession();
		if (session && check(session)) return session;
		await page.waitForTimeout(250);
	}
	assert.fail(`${message} (last session: ${JSON.stringify(session)})`);
}

async function createCard(columnId, title, assigneeIds) {
	const res = await page.request.post(wsApi("/cards"), {
		headers: await csrfHeaders(),
		data: { columnId, title, assigneeIds },
	});
	assert.equal(res.status(), 201, `creating "${title}" should succeed`);
	return res.json();
}

const mainNav = () => page.getByRole("navigation", { name: "Main" }).first();
const picker = () =>
	page.getByRole("heading", { name: "What do you want to focus on?" });
const pickerRow = (title) => page.getByRole("button", { name: title });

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
	await mainNav().waitFor();
	workspaceId = await pickWorkspace();
	// Start from no live session, so /focus shows the picker.
	await finishSession();

	const me = await page.request.get(`${BASE_URL}/api/auth/me`);
	const userId = (await me.json()).user.id;
	assert.ok(Number.isInteger(userId), "signed-in user should have an id");

	const board = await page.request.get(wsApi("/board"));
	assert.equal(board.status(), 200);
	const columnId = (await board.json()).columns.find((c) => !c.isDone)?.id;
	assert.ok(Number.isInteger(columnId), "the board should have an open column");

	assignedId = (await createCard(columnId, ASSIGNED_TITLE, [userId])).id;
	const unassigned = await createCard(columnId, UNASSIGNED_TITLE, []);
	unassignedId = unassigned.id;
	assert.deepEqual(unassigned.assignees, [], "the second card has no assignee");
	await page.reload();
	await mainNav().waitFor();
});

after(async () => {
	if (page) await finishSession().catch(() => undefined);
	for (const id of [assignedId, unassignedId]) {
		if (!id) continue;
		await page.request
			.delete(wsApi(`/cards/${id}`), { headers: await csrfHeaders() })
			.catch(() => undefined);
	}
	await browser?.close();
});

test("the sidebar Focus link opens the picker with your assigned tasks only", async () => {
	await mainNav().getByRole("link", { name: "Focus", exact: true }).click();
	await page.waitForURL((url) => url.pathname === "/focus");
	await picker().waitFor({ timeout: 30_000 });
	await page.getByText("Assigned to you", { exact: true }).waitFor();
	await pickerRow(ASSIGNED_TITLE).waitFor({ timeout: 30_000 });
	assert.equal(
		await pickerRow(UNASSIGNED_TITLE).count(),
		0,
		"an unassigned task is not in the default list",
	);
});

test("picking a task opens focus ready, and the timer starts only on Start", async () => {
	await pickerRow(ASSIGNED_TITLE).click();
	const start = page.getByRole("button", { name: "Start", exact: true });
	await start.waitFor({ timeout: 30_000 });
	const ready = await waitForSession(
		(s) => s.taskId === assignedId,
		"picking should start a session on the assigned task",
	);
	assert.equal(ready.state, "ready", "the timer waits for Start");
	await start.click();
	await waitForSession(
		(s) => s.taskId === assignedId && s.state === "running",
		"Start should run the timer",
	);
});

test("during a session the Focus link shows it is active and opens it", async () => {
	await page.goto(`${BASE_URL}/board`);
	const active = mainNav().getByRole("link", {
		name: "Focus, session active",
		exact: true,
	});
	await active.waitFor({ timeout: 30_000 });
	await active.click();
	await page.waitForURL((url) => url.pathname === "/focus");
	await page
		.getByRole("button", { name: "Choose another task", exact: true })
		.waitFor({ timeout: 30_000 });
	await page.getByText(ASSIGNED_TITLE).first().waitFor();
	assert.equal(
		await picker().count(),
		0,
		"the live session shows, not the picker",
	);
});

test("Choose another task finds any task and switches through Switch focus?", async () => {
	await page
		.getByRole("button", { name: "Choose another task", exact: true })
		.click();
	const search = page.getByRole("searchbox", { name: "Search tasks" });
	await search.fill(UNASSIGNED_TITLE);
	await pickerRow(UNASSIGNED_TITLE).waitFor({ timeout: 30_000 });
	await pickerRow(UNASSIGNED_TITLE).click();
	const dialog = page.getByRole("dialog", { name: "Switch focus" });
	await dialog.waitFor({ timeout: 15_000 });
	await dialog
		.getByRole("button", { name: "Switch focus", exact: true })
		.click();
	await waitForSession(
		(s) => s.taskId === unassignedId,
		"confirming should move the session to the searched task",
	);
	await page.getByText(UNASSIGNED_TITLE).first().waitFor({ timeout: 30_000 });
});

/** "Switch focus?" over the assigned card, with its Escape listener attached. */
async function openSwitchDialogFromCard() {
	await page
		.getByRole("button", { name: "Focus on this task", exact: true })
		.click();
	const dialog = page.getByRole("dialog", { name: "Switch focus" });
	const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
	await cancel.waitFor({ timeout: 15_000 });
	// Focus lands on Cancel in the same commit that attaches the listener.
	await page.waitForFunction(
		(button) => document.activeElement === button,
		await cancel.elementHandle(),
	);
	return dialog;
}

test("Escape on Switch focus? leaves the card panel open", async () => {
	await page.goto(`${BASE_URL}/board/card/${assignedId}`);
	const panel = page.getByRole("dialog", {
		name: `Card details: ${ASSIGNED_TITLE}`,
	});
	await panel.waitFor({ timeout: 30_000 });
	const dialog = await openSwitchDialogFromCard();
	await page.keyboard.press("Escape");
	await dialog.waitFor({ state: "detached" });
	assert.equal(await panel.count(), 1, "the card panel stays open");
	assert.equal(new URL(page.url()).pathname, `/board/card/${assignedId}`);
	assert.equal((await currentSession())?.taskId, unassignedId);
});

test("Switch focus works when the live session ended in another tab", async () => {
	const dialog = await openSwitchDialogFromCard();
	// The API call stands in for the other tab; this page hears it live.
	await finishSession();
	assert.equal(await currentSession(), null, "the session should be finished");
	await mainNav()
		.getByRole("link", { name: "Focus", exact: true })
		.waitFor({ timeout: 15_000 });
	await dialog
		.getByRole("button", { name: "Switch focus", exact: true })
		.click();
	await page.waitForURL((url) => url.pathname === "/focus");
	await waitForSession(
		(s) => s.taskId === assignedId,
		"confirming should focus the card's task",
	);
});
