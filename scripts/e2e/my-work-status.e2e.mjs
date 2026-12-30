// End-to-end check of #282: the leading circle on a My Work row opens a
// status picker instead of marking the work done at once. Escape leaves the
// status as it was, In Progress moves the card to the in_progress status, and
// Done takes the row out of the Active list.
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

const CARD_TITLE = `E2E status picker ${Date.now()}`;

let browser;
let context;
let page;
let workspaceId;
let cardId;
let cardKey;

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

/** The card's status as My Work's detail endpoint reports it. */
async function cardStatus() {
	const res = await page.request.get(
		`${BASE_URL}/api/my-work/${workspaceId}/board/${cardKey}`,
	);
	assert.equal(res.status(), 200, "the card should be in My Work");
	return (await res.json()).status;
}

const row = () => page.locator(`li[data-work-item-key="${cardKey}"]`);
const circle = () => row().getByRole("button", { name: "Change status" });
const menu = () => page.getByRole("menu", { name: "Change status" });
const choice = (name) => menu().getByRole("menuitemradio", { name });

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
	workspaceId = await pickWorkspace();

	const me = await page.request.get(`${BASE_URL}/api/auth/me`);
	const userId = (await me.json()).user.id;
	assert.ok(Number.isInteger(userId), "signed-in user should have an id");

	const board = await page.request.get(wsApi("/board"));
	assert.equal(board.status(), 200);
	const columnId = (await board.json()).columns.find((c) => !c.isDone)?.id;
	assert.ok(Number.isInteger(columnId), "the board should have an open column");

	const card = await page.request.post(wsApi("/cards"), {
		headers: await csrfHeaders(),
		data: { columnId, title: CARD_TITLE, assigneeIds: [userId] },
	});
	assert.equal(card.status(), 201, "creating the test card should succeed");
	const created = await card.json();
	cardId = created.id;
	cardKey = created.key;
	assert.ok(cardKey, "the new card should have a key");

	await page.goto(`${BASE_URL}/my-work?q=${encodeURIComponent(CARD_TITLE)}`);
	await row().waitFor({ timeout: 30_000 });
});

after(async () => {
	if (cardId) {
		await page.request
			.delete(wsApi(`/cards/${cardId}`), { headers: await csrfHeaders() })
			.catch(() => undefined);
	}
	await browser?.close();
});

test("Enter on the circle opens the picker, Escape closes it and keeps the status", async () => {
	const before = await cardStatus();
	await circle().focus();
	await page.keyboard.press("Enter");
	await menu().waitFor({ state: "visible" });
	assert.equal(await circle().getAttribute("aria-expanded"), "true");
	assert.deepEqual(await menu().getByRole("menuitemradio").allTextContents(), [
		"In Progress",
		"Done",
	]);
	await page.keyboard.press("Escape");
	await menu().waitFor({ state: "detached" });
	assert.equal(
		await page.evaluate(() =>
			document.activeElement?.getAttribute("aria-label"),
		),
		"Change status",
		"focus should return to the circle",
	);
	await row().waitFor();
	assert.equal((await cardStatus()).id, before.id);
});

test("choosing In Progress moves the card and shows Tracker's progress glyph", async () => {
	await circle().click();
	const inProgress = choice("In Progress");
	await page.waitForFunction(
		() =>
			document
				.querySelector('[role="menuitemradio"]')
				?.getAttribute("aria-disabled") !== "true",
	);
	await inProgress.click();
	await row()
		.getByTestId("my-work-status-glyph-progress")
		.waitFor({ timeout: 15_000 });
	assert.equal((await cardStatus()).slot, "in_progress");
});

// #437: once the rows are on screen, the loading skeleton must not replace
// them. A list that lands just under the skeleton's 200ms show delay used to
// let the skeleton cover a loaded list for 300ms. Real browsers rarely hit
// that window, so this guards the behaviour rather than proving the fix.
test("the list stays on screen once its rows appear", async () => {
	const isActiveList = (url) =>
		url.pathname === "/api/my-work" &&
		url.searchParams.get("scope") === "active";
	const delayList = async (route) => {
		await new Promise((resolve) => setTimeout(resolve, 180));
		await route.continue();
	};
	await page.route(isActiveList, delayList);
	try {
		await page.reload();
		await row().waitFor({ timeout: 30_000 });
		const skeleton = page.getByTestId("my-work-loading");
		const deadline = Date.now() + 600;
		while (Date.now() < deadline) {
			assert.equal(await skeleton.count(), 0, "the skeleton came back");
			assert.ok(await row().isVisible(), "the row left the list");
			await page.waitForTimeout(50);
		}
	} finally {
		await page.unroute(isActiveList, delayList);
	}
});

test("the picker marks In Progress as current, and Done takes the row off Active", async () => {
	await circle().click();
	assert.equal(
		await choice("In Progress").getAttribute("aria-checked"),
		"true",
	);
	// The row leaves the list optimistically, before the request lands, so wait
	// for the POST itself before reading the status back.
	const [saved] = await Promise.all([
		page.waitForResponse(
			(res) =>
				res.request().method() === "POST" &&
				new URL(res.url()).pathname ===
					`/api/my-work/${workspaceId}/${encodeURIComponent(cardKey)}/done`,
		),
		choice("Done").click(),
	]);
	assert.equal(saved.status(), 200, "marking the card done should succeed");
	await row().waitFor({ state: "detached", timeout: 15_000 });
	assert.equal((await cardStatus()).slot, "done");
});
