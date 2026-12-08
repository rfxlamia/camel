// End-to-end check of the avatar flow: a signed-in person builds an avatar in
// Settings, sees it on their chips, then removes it.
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
let context;
let page;
let userId;

async function csrfHeaders() {
	const cookies = await context.cookies(BASE_URL);
	const token = cookies.find((cookie) => cookie.name === "csrf_token")?.value;
	return token ? { "X-CSRF-Token": decodeURIComponent(token) } : {};
}

async function avatarStatus() {
	// A fresh query string so no cached 404 or SVG answers for the server.
	const res = await page.request.get(
		`${BASE_URL}/api/avatars/${userId}?e2e=${Date.now()}`,
		{ maxRedirects: 0 },
	);
	return { status: res.status(), type: res.headers()["content-type"] ?? "" };
}

async function clearAvatar() {
	const res = await page.request.delete(`${BASE_URL}/api/avatars/me`, {
		headers: await csrfHeaders(),
	});
	assert.equal(res.status(), 204, "clearing the avatar should succeed");
}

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
	const me = await page.request.get(`${BASE_URL}/api/auth/me`);
	userId = (await me.json()).user.id;
	assert.ok(Number.isInteger(userId), "signed-in user should have an id");
	await clearAvatar();
});

after(async () => {
	if (page && userId) await clearAvatar();
	await browser?.close();
});

test("an avatar saved in Settings shows on the user's chips, and Remove clears it", async () => {
	assert.equal(
		(await avatarStatus()).status,
		404,
		"the demo account starts with no avatar and no sign-in photo",
	);

	await page.goto(`${BASE_URL}/settings`);
	const section = page
		.getByRole("button", { name: "Your avatar", exact: true })
		.locator("..");
	await section.getByRole("button", { name: "Next hair", exact: true }).click();
	await section
		.getByRole("button", { name: "Save avatar", exact: true })
		.click();
	await page.getByText("Avatar saved", { exact: true }).waitFor();

	const saved = await avatarStatus();
	assert.equal(saved.status, 200);
	assert.match(saved.type, /^image\/svg\+xml/);

	// The header presence chip (titled "<name> (you)") shows the image once it loads.
	const chip = page.locator('[title$="(you)"] img');
	await chip.waitFor({ state: "visible", timeout: 10_000 });
	assert.match((await chip.getAttribute("src")) ?? "", /^\/api\/avatars\/\d+/);
	assert.ok(
		await chip.evaluate((img) => img.complete && img.naturalWidth > 0),
		"the chip image should have loaded",
	);

	await section.getByRole("button", { name: "Remove", exact: true }).click();
	await page.getByText("Avatar removed", { exact: true }).waitFor();
	assert.equal((await avatarStatus()).status, 404);
});
