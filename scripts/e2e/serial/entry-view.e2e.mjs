// End-to-end check of #471: a project opens on the linked, remembered or
// shared view; the memory is one person's, in one project; only those who
// manage a project change its shared default.
//
// Both accounts use one browser context, so they share local storage as two
// people on one computer would.
//
// Needs a running Camel (client + server) with the seeded demo account and a
// second member of its workspace, as the UI screenshots workflow sets up.
// Usage: BASE_URL=http://127.0.0.1:5173 npm run test:e2e:serial

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const OWNER = process.env.DEMO_USERNAME ?? "demo";
const MEMBER = process.env.TEAMMATE_USERNAME ?? "sinta";
const PASSWORD = process.env.DEMO_PASSWORD ?? "password";

const stamp = Date.now();
const FIRST = `E2E entry first ${stamp}`;
const SECOND = `E2E entry second ${stamp}`;

let browser;
let context;
let page;
let workspaceId;
/** The two projects' ids. */
let first;
let second;

const api = (path) => `${BASE_URL}/api/workspaces/${workspaceId}${path}`;

async function csrfHeaders() {
	const cookies = await context.cookies(BASE_URL);
	const token = cookies.find((cookie) => cookie.name === "csrf_token")?.value;
	return token ? { "X-CSRF-Token": decodeURIComponent(token) } : {};
}

/** Signs in afresh; local storage stays, as it does after signing out. */
async function signIn(username) {
	await context.clearCookies();
	await page.goto(`${BASE_URL}/login`);
	await page.getByPlaceholder("Username").fill(username);
	await page.getByPlaceholder("Password").fill(PASSWORD);
	await page.getByRole("button", { name: "Sign in", exact: true }).click();
	await page.waitForURL((url) => url.pathname.startsWith("/board"), {
		timeout: 30_000,
	});
}

async function listed(id) {
	const res = await page.request.get(api("/tracker/projects"));
	assert.equal(res.status(), 200, "listing the projects succeeds");
	return (await res.json()).find((project) => project.id === id);
}

/** The URL names the view only once the project has loaded. */
async function shows(id, view) {
	await page.waitForURL(
		`${BASE_URL}/projects/${id}?view=${view.toLowerCase()}`,
	);
	await page
		.getByRole("group", { name: "View" })
		.getByRole("button", {
			name: view === "List" ? "Planning" : view,
			exact: true,
			pressed: true,
		})
		.waitFor();
}

/** Loads the project's link without a view. */
async function opens(id, view) {
	await page.goto(`${BASE_URL}/projects/${id}`);
	await shows(id, view);
}

async function openSettings() {
	await page
		.getByRole("button", { name: "Project settings", exact: true })
		.click();
	const dialog = page.getByRole("dialog", { name: "Project settings" });
	await dialog.waitFor();
	return dialog;
}

async function createProject(name) {
	const res = await page.request.post(api("/tracker/projects"), {
		headers: await csrfHeaders(),
		data: { name },
	});
	assert.equal(res.status(), 201, `creating ${name} succeeds`);
	return (await res.json()).id;
}

before(async () => {
	browser = await chromium.launch();
	context = await browser.newContext({
		viewport: { width: 1280, height: 800 },
		reducedMotion: "reduce",
	});
	page = await context.newPage();
	await signIn(OWNER);
	const res = await page.request.get(`${BASE_URL}/api/workspaces`);
	assert.equal(res.status(), 200);
	workspaceId = (await res.json()).workspaces[0].id;
	first = await createProject(FIRST);
	second = await createProject(SECOND);
});

after(async () => {
	// Only the owner may delete a project, and a failed test may have left the
	// member signed in.
	try {
		await signIn(OWNER);
		const headers = await csrfHeaders();
		for (const id of [first, second]) {
			if (id)
				await page.request.delete(api(`/tracker/projects/${id}`), { headers });
		}
	} catch {
		// A leftover test project is harmless.
	}
	await browser?.close();
});

test("a personal view survives a reload and stays in its project", async () => {
	await opens(first, "Timeline");
	await page
		.getByRole("group", { name: "View" })
		.getByRole("button", { name: "Board", exact: true })
		.click();
	await shows(first, "Board");
	await opens(first, "Board");
	await opens(second, "Timeline");
	assert.equal((await listed(first)).defaultView, "timeline");

	const dialog = await openSettings();
	const saved = page.waitForResponse(
		(res) =>
			res.request().method() === "PATCH" &&
			res.url() === api(`/tracker/projects/${second}/settings`),
	);
	await dialog
		.getByRole("combobox", { name: "Default view" })
		.selectOption("planning");
	assert.equal((await saved).status(), 200, "saving the default succeeds");
});

test("another person has their own views, and a link wins over them", async () => {
	await signIn(MEMBER);
	await opens(first, "Timeline");
	await opens(second, "Planning");

	const dialog = await openSettings();
	assert.equal(
		await dialog.getByRole("combobox", { name: "Default view" }).count(),
		0,
		"a member cannot change the default",
	);
	await dialog.getByText("Default view", { exact: true }).waitFor();
	await dialog.locator("span").getByText("Planning", { exact: true }).waitFor();
	await page.keyboard.press("Escape");
	await dialog.waitFor({ state: "detached" });
	const refused = await page.request.patch(
		api(`/tracker/projects/${second}/settings`),
		{
			headers: await csrfHeaders(),
			data: { version: (await listed(second)).version, defaultView: "board" },
		},
	);
	assert.equal(refused.status(), 403, "the server refuses the member");

	// The member remembers Planning here and the default is Planning too.
	await page.goto(`${BASE_URL}/projects/${second}?view=list`);
	await shows(second, "List");
	assert.equal((await listed(first)).defaultView, "timeline");
	assert.equal((await listed(second)).defaultView, "planning");

	// The owner's memory is still there after someone else used the computer.
	await signIn(OWNER);
	await opens(first, "Board");
});
