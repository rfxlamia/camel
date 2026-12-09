// End-to-end check of the sidebar nudge card: the count endpoint carries the
// due-soon summary, the card shows the Camel with its line, and "Not now"
// hides it for the rest of the day, across a reload.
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

// The card says "today" when the due date is the browser's own date.
const pad = (n) => String(n).padStart(2, "0");
const now = new Date();
const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

let browser;
let context;
let page;

before(async () => {
	browser = await chromium.launch();
	// The card shows only at lg (1024px) and up, with the sidebar expanded.
	context = await browser.newContext({
		viewport: { width: 1280, height: 800 },
	});
	await context.addInitScript(() => {
		if (sessionStorage.getItem("nudge-e2e-ready")) return;
		sessionStorage.setItem("nudge-e2e-ready", "1");
		localStorage.removeItem("camel.nudge.dismissedOn");
		localStorage.removeItem("camel.sidebar.collapsed");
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

test("the count endpoint returns the nudge summary", async () => {
	const res = await page.request.get(`${BASE_URL}/api/my-work/count`);
	assert.equal(res.status(), 200);
	const body = await res.json();
	assert.ok(Number.isInteger(body.count) && body.count >= 0);
	assert.ok(Number.isInteger(body.nudge.overdue));
	assert.ok(Number.isInteger(body.nudge.dueSoon));
	for (const date of [body.nudge.firstDue, body.nudge.lastDue])
		assert.ok(date === null || /^\d{4}-\d{2}-\d{2}$/.test(date));
});

test("the sidebar card shows the Camel and its line, and Not now hides it until tomorrow", async () => {
	// Fixed data so the line is known whatever the demo board holds.
	await page.route("**/api/my-work/count", (route) =>
		route.fulfill({
			json: {
				count: 4,
				nudge: { overdue: 0, dueSoon: 3, firstDue: today, lastDue: today },
			},
		}),
	);
	await page.goto(`${BASE_URL}/board`);

	const card = page.getByRole("region", { name: "Your week" });
	await card.getByText("3 tasks due today. You're on track.").waitFor();
	// waitFor, not a one-shot isVisible: the card can unmount for a moment
	// when the event stream (re)connects and the count reloads.
	await card.getByRole("img", { name: "Camel" }).waitFor();
	assert.equal(await card.getByRole("link").getAttribute("href"), "/my-work");

	await card.getByRole("button", { name: "Not now", exact: true }).click();
	await card.waitFor({ state: "detached" });
	assert.equal(
		await page.evaluate(() => localStorage.getItem("camel.nudge.dismissedOn")),
		today,
	);

	// Wait for the count to land after the reload before checking the card.
	const counted = page.waitForResponse("**/api/my-work/count");
	await page.reload();
	await counted;
	await page.getByRole("navigation", { name: "Main" }).waitFor();
	assert.equal(await card.count(), 0, "the card stays hidden after a reload");
});
