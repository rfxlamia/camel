// End-to-end check of #557: on a project's page a member deletes a Task with a
// Subtask. The app asks what happens to the Subtask, shows a preview, and
// Cancel changes nothing.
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
const PROJECT_NAME = `E2E trash ${stamp}`;
const PARENT = `E2E delete ${stamp}`;
const CHILD = `E2E under ${stamp}`;

let browser;
let context;
let page;
let workspaceId;
let projectId;
let parent;
let child;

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

async function stored(key) {
	const res = await page.request.get(wsApi(`/work-items/${key}`));
	return { status: res.status(), item: await res.json() };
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
	projectId = (await create("/tracker/projects", { name: PROJECT_NAME })).id;
	parent = await create("/work-items", { title: PARENT, projectId });
	child = await create(`/work-items/${parent.key}/subtasks`, { title: CHILD });
});

after(async () => {
	// Cleanup is best effort: a leftover test card or project is harmless.
	for (const item of [child, parent]) {
		if (!item) continue;
		await page.request
			.delete(wsApi(`/cards/${item.id}`), { headers: await csrfHeaders() })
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

test("deleting a Task asks about its Subtask, and Cancel changes nothing", async () => {
	const choose = async () => {
		await page.goto(`${BASE_URL}/projects/${projectId}?view=list`);
		await page
			.getByRole("button", { name: `More properties for ${parent.key}` })
			.click();
		await page.getByRole("button", { name: `Delete ${parent.key}` }).click();
		const choices = dialog(`Delete ${parent.key}?`);
		await choices.getByRole("radio", { name: "Delete them too" }).check();
		await choices.getByRole("button", { name: "Review changes" }).click();
		const preview = dialog(`Delete ${parent.key}?`);
		await preview.getByText(`${child.key} ${CHILD}`).waitFor();
		return preview;
	};

	const first = await choose();
	await first.getByRole("button", { name: "Cancel" }).click();
	await first.waitFor({ state: "detached" });
	assert.equal((await stored(parent.key)).status, 200);
	assert.equal((await stored(child.key)).status, 200);

	const second = await choose();
	await second.getByRole("button", { name: "Move to Trash" }).click();
	await page.getByText(`${parent.key} moved to Trash.`).waitFor();
	assert.equal((await stored(parent.key)).status, 404);
	assert.equal((await stored(child.key)).status, 404);
});

// Restores what the test above deleted, so it runs after it and needs no
// further sign-in.
test("Trash brings the Task and its Subtask back", async () => {
	await page.goto(`${BASE_URL}/projects/${projectId}?view=list`);
	await page.getByRole("button", { name: "Trash", exact: true }).click();
	const trash = dialog("Trash");
	await trash.getByText(PARENT).waitFor();
	// Both were deleted together, so their group restores as one.
	await trash
		.locator("div.border-t", { hasText: PARENT })
		.getByRole("button", { name: "Restore all" })
		.click();
	await trash.getByText("2 items were restored.").waitFor();
	assert.equal((await stored(parent.key)).status, 200);
	assert.equal((await stored(child.key)).item.parent?.key, parent.key);

	await page.keyboard.press("Escape");
	await trash.waitFor({ state: "detached" });
});
