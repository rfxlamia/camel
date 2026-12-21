// End-to-end check of the Settings modal (issue #325): Settings opens over the
// current view without leaving it, switches between Profile and General,
// closes back to the same view, and /settings still deep links into it.
//
// Needs a running Camel (client + server) with the seeded demo account able to
// sign in, as the UI screenshots workflow sets up.
// Usage: BASE_URL=http://127.0.0.1:5173 npm run test:e2e

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const USERNAME = process.env.DEMO_USERNAME ?? "demo";
const PASSWORD = process.env.DEMO_PASSWORD ?? "password";

let browser;
let page;

before(async () => {
	browser = await chromium.launch();
	const context = await browser.newContext({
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
});

after(async () => {
	await browser?.close();
});

test("Settings opens over the board and closes back to the same view", async () => {
	await page.goto(`${BASE_URL}/board`);
	const view = page.locator("main > *").first();
	await view.waitFor();
	// Mark the board's DOM node: if the view remounted, the mark would be gone.
	await view.evaluate((el) => el.setAttribute("data-e2e-mark", "board"));

	await page
		.getByRole("button", { name: "Settings", exact: true })
		.first()
		.click();
	const dialog = page.getByRole("dialog", { name: "Settings" });
	await dialog.waitFor();
	assert.equal(new URL(page.url()).pathname, "/board");
	assert.equal(await page.locator('[data-e2e-mark="board"]').count(), 1);

	await dialog.getByRole("button", { name: "General", exact: true }).click();
	assert.equal(
		await dialog
			.getByRole("button", { name: "General", exact: true })
			.getAttribute("aria-current"),
		"page",
	);
	await dialog.getByText("Editing workspace").waitFor();

	await page.keyboard.press("Escape");
	await dialog.waitFor({ state: "detached" });
	assert.equal(new URL(page.url()).pathname, "/board");
	assert.equal(
		await page.locator('[data-e2e-mark="board"]').count(),
		1,
		"the board should not remount while Settings is open",
	);
});

// #454: subsections sit one level below their Settings panel title. Starts
// from the board the previous test left open: a page load would spend two
// requests of the run's shared /api/auth budget (see workspace-a11y.e2e.mjs).
test("General panel nests Workspace timezone below its h3 title", async () => {
	await page
		.getByRole("button", { name: "Settings", exact: true })
		.first()
		.click();
	const dialog = page.getByRole("dialog", { name: "Settings" });
	await dialog.waitFor();
	await dialog.getByRole("button", { name: "General", exact: true }).click();
	await dialog
		.getByRole("heading", { level: 3, name: "General", exact: true })
		.waitFor();
	await dialog
		.getByRole("heading", { level: 4, name: "Workspace timezone" })
		.waitFor();
	assert.equal(
		await dialog
			.getByRole("heading", { level: 3, name: "Workspace timezone" })
			.count(),
		0,
	);
	await page.keyboard.press("Escape");
	await dialog.waitFor({ state: "detached" });
});

test("/settings deep link opens Settings on Profile over the board", async () => {
	await page.goto(`${BASE_URL}/settings`);
	const dialog = page.getByRole("dialog", { name: "Settings" });
	await dialog.waitFor();
	assert.equal(
		await dialog
			.getByRole("button", { name: "Profile", exact: true })
			.getAttribute("aria-current"),
		"page",
	);
	await page.waitForURL((url) => url.pathname === "/board");

	await dialog.getByRole("button", { name: "Close settings" }).click();
	await dialog.waitFor({ state: "detached" });
	assert.equal(new URL(page.url()).pathname, "/board");
});

test("header Invite opens Invite Link, staying on the page", async () => {
	await page.goto(`${BASE_URL}/dashboard`);
	// Wait out the "Loading dashboard..." placeholder: it is replaced by the
	// loaded view, so marking it would look like a remount.
	await page.getByText("This week compared with last week.").waitFor();
	const view = page.locator("main > *").first();
	await view.evaluate((el) => el.setAttribute("data-e2e-mark", "dashboard"));

	const header = page.getByRole("banner");
	const invite = header.getByRole("button", { name: "Invite", exact: true });
	await invite.click();
	const dialog = page.getByRole("dialog", { name: "Invite Link" });
	await dialog.waitFor();
	assert.equal(
		await header.getByRole("button", { name: "Copy invite link" }).count(),
		0,
	);
	assert.equal(await page.getByRole("dialog", { name: "Settings" }).count(), 0);
	assert.equal(new URL(page.url()).pathname, "/dashboard");

	await page.keyboard.press("Escape");
	await dialog.waitFor({ state: "detached" });
	assert.ok(await invite.evaluate((el) => el === document.activeElement));
	assert.equal(new URL(page.url()).pathname, "/dashboard");
	assert.equal(
		await page.locator('[data-e2e-mark="dashboard"]').count(),
		1,
		"the dashboard should not remount while Invite Link is open",
	);
});
