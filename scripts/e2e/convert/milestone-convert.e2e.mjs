// End-to-end check of #539: a milestone added while the "Convert milestones to
// phases" dialog is open shows its own name, a name already typed stays, and
// both become phases.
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
const PROJECT_NAME = `E2E milestones ${Date.now()}`;

let browser;
let context;
let page;
let workspaceId;
let projectId;

const wsApi = (path) => `${BASE_URL}/api/workspaces/${workspaceId}${path}`;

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

const addMilestone = (name, date) =>
	create(`/tracker/projects/${projectId}/milestones`, {
		name,
		startDate: date,
		endDate: date,
	});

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
	await addMilestone("Launch", "2026-12-08");
});

after(async () => {
	// Cleanup is best effort: a leftover test project is harmless.
	if (projectId) {
		await page.request
			.delete(wsApi(`/tracker/projects/${projectId}`), {
				headers: await csrfHeaders(),
			})
			.catch(() => undefined);
	}
	await browser?.close();
});

test("a milestone added while the convert dialog is open keeps its name", async () => {
	await page.goto(`${BASE_URL}/projects/${projectId}`);
	// The notice's button and the dialog's submit button share this label.
	await page
		.locator(".driver-popover")
		.getByRole("button", { name: "Convert to phases" })
		.click();
	const dialog = page.getByRole("dialog", {
		name: "Convert milestones to phases",
		exact: true,
	});
	const launch = dialog.getByLabel(/^Phase name for Launch /);
	await launch.fill("Launch week");

	await addMilestone("GA", "2026-12-18");
	const ga = dialog.getByLabel(/^Phase name for GA /);
	await ga.waitFor();
	assert.equal(await ga.inputValue(), "GA");
	assert.equal(await launch.inputValue(), "Launch week");
	assert.equal(await dialog.getByText("Enter a name.").count(), 0);

	await dialog.getByRole("button", { name: "Convert to phases" }).click();
	await dialog.waitFor({ state: "detached" });
	const res = await page.request.get(wsApi("/tracker/projects"));
	const project = (await res.json()).find((p) => p.id === projectId);
	assert.deepEqual(
		project.phases.map((phase) => phase.name),
		["Launch week", "GA"],
	);
});
