// End-to-end check of #279: a click on a board card's body slides the
// "Open details" row out at once (no one-second hover wait), the row's button
// opens the detail panel, and a drag that drops in place leaves the row shut.
// In that panel, Escape in the Assignees list (#505) or the Report issue chat
// (#506) closes only that layer and keeps an unsaved title.
// And #630: after a card is deleted under an open task drawer, one Back leaves
// the Board, in the browser's own history.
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

const CARD_TITLE = `E2E click reveal ${Date.now()}`;
// Well under the 1s hover reveal (CARD_DETAILS_HOVER_MS), so only the click
// can have opened the row.
const CLICK_REVEAL_MS = 600;

let browser;
let context;
let page;
let workspaceId;
let cardId;
let columnId;
/** Cards of single tests, deleted at the end if they are still there. */
const extraCardIds = [];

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

before(async () => {
	browser = await chromium.launch();
	context = await browser.newContext({
		viewport: { width: 1280, height: 800 },
	});
	page = await context.newPage();
	// Report issue only shows where ticket intake is configured. The app asks
	// once, after sign-in, so faking it here costs no extra page load.
	await page.route(/\/api\/.*intake.*config/i, (route) =>
		route.fulfill({ json: { enabled: true } }),
	);
	await page.goto(`${BASE_URL}/login`);
	await page.getByPlaceholder("Username").fill(USERNAME);
	await page.getByPlaceholder("Password").fill(PASSWORD);
	await page.getByRole("button", { name: "Sign in", exact: true }).click();
	await page.waitForURL((url) => url.pathname.startsWith("/board"), {
		timeout: 30_000,
	});
	await page.getByRole("navigation", { name: "Main" }).first().waitFor();
	workspaceId = await pickWorkspace();

	const board = await page.request.get(wsApi("/board"));
	assert.equal(board.status(), 200);
	columnId = (await board.json()).columns[0]?.id;
	assert.ok(Number.isInteger(columnId), "the board should have a column");

	const card = await page.request.post(wsApi("/cards"), {
		headers: await csrfHeaders(),
		data: { columnId, title: CARD_TITLE },
	});
	assert.equal(card.status(), 201, "creating the test card should succeed");
	cardId = (await card.json()).id;
});

after(async () => {
	if (page) {
		const headers = await csrfHeaders().catch(() => ({}));
		for (const id of [cardId, ...extraCardIds].filter(Boolean))
			await page.request
				.delete(wsApi(`/cards/${id}`), { headers })
				.catch(() => undefined);
	}
	await browser?.close();
});

function findCard(title = CARD_TITLE) {
	const openDetails = page.getByRole("button", {
		name: `Open details for ${title}`,
		exact: true,
	});
	const card = page
		.locator('[aria-roledescription="sortable"]', { has: openDetails })
		.first();
	return { card, openDetails, revealed: card.locator("[data-revealed]") };
}

test("a click on the card body reveals Open details at once, and the button opens the panel", async () => {
	await page.goto(`${BASE_URL}/board`);
	const { card, openDetails, revealed } = findCard();
	await card.waitFor();

	await card.getByText(CARD_TITLE, { exact: true }).click();
	await revealed.waitFor({ state: "attached", timeout: CLICK_REVEAL_MS });

	const panel = page.getByRole("dialog", {
		name: `Card details: ${CARD_TITLE}`,
	});
	assert.equal(await panel.count(), 0, "a body click only reveals the row");

	await openDetails.click();
	await panel.waitFor();
	await panel.getByRole("button", { name: "Close panel" }).click();
	await panel.waitFor({ state: "detached" });
});

test("a drag that drops in place keeps the row shut", async () => {
	await page.goto(`${BASE_URL}/board`);
	const { card, revealed } = findCard();
	await card.waitFor();

	const box = await card.boundingBox();
	assert.ok(box, "the card should be on screen");
	const x = box.x + box.width / 2;
	const y = box.y + 12;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x, y + 40, { steps: 5 });
	await page.mouse.move(x, y, { steps: 5 });
	await page.mouse.up();

	// After the drop the pointer is back over the card, which starts the 1s
	// hover timer, so look before that could reveal the row.
	await page.waitForTimeout(250);
	assert.equal(await revealed.count(), 0, "dropping must not reveal the row");
});

/** The test card's panel, opened from the loaded board, with an unsaved title. */
async function openPanelWithEdit(editedTitle) {
	const { card, openDetails, revealed } = findCard();
	// The row stays open after an earlier test used it, and a click would shut it.
	if ((await revealed.count()) === 0) {
		await card.getByText(CARD_TITLE, { exact: true }).click();
		await revealed.waitFor({ state: "attached" });
	}
	await openDetails.click();
	const panel = page.getByRole("dialog", {
		name: `Card details: ${CARD_TITLE}`,
	});
	await panel.waitFor();
	const title = panel.getByPlaceholder("Card title");
	await title.fill(editedTitle);
	return { panel, title };
}

/** Escape closed only the inner layer; the next Escape closes the panel. */
async function assertPanelKeptThenClosed({ panel, title }, editedTitle) {
	assert.equal(await panel.count(), 1, "the card panel stays open");
	assert.equal(new URL(page.url()).pathname, `/board/card/${cardId}`);
	assert.equal(await title.inputValue(), editedTitle, "the edit is kept");
	await page.keyboard.press("Escape");
	await panel.waitFor({ state: "detached" });
	assert.equal(new URL(page.url()).pathname, "/board");
}

test("Escape in the Assignees list keeps the card panel and its edit (#505)", async () => {
	const edited = `${CARD_TITLE} edited 505`;
	const opened = await openPanelWithEdit(edited);
	const search = opened.panel.getByPlaceholder("Search members…");
	await search.fill("nobody-has-this-name");
	const members = opened.panel.getByRole("listbox", {
		name: "Workspace members",
	});
	// A press on plain text moves focus to <main>; the list has to survive it.
	await members.getByText("No matching members").click();
	assert.equal(await members.count(), 1, "a press inside keeps the list open");
	assert.equal(await search.inputValue(), "nobody-has-this-name");
	await page.keyboard.press("Escape");
	await members.waitFor({ state: "detached" });
	await assertPanelKeptThenClosed(opened, edited);
});

test("Escape in the Report issue chat keeps the card panel and its edit (#506)", async () => {
	const edited = `${CARD_TITLE} edited 506`;
	const opened = await openPanelWithEdit(edited);
	// Scoped to the panel: the floating button has the same name.
	await opened.panel.getByRole("button", { name: "Report issue" }).click();
	const chat = page.getByRole("dialog", { name: "Report issue from card" });
	await chat.waitFor();
	await chat.getByLabel("Your message").fill("Half a message");
	await page.keyboard.press("Escape");
	await chat.waitFor({ state: "detached" });
	await assertPanelKeptThenClosed(opened, edited);
});

test("one Back leaves the Board after a card is deleted under a task drawer (#630)", async () => {
	const stamp = Date.now();
	const [deleted, other] = [`E2E deleted ${stamp}`, `E2E drawer ${stamp}`];
	for (const title of [deleted, other]) {
		const res = await page.request.post(wsApi("/cards"), {
			headers: await csrfHeaders(),
			data: { columnId, title },
		});
		assert.equal(res.status(), 201, `creating "${title}" should succeed`);
		extraCardIds.push((await res.json()).id);
	}
	const items = await page.request.get(wsApi("/work-items"));
	assert.equal(items.status(), 200);
	const { key } = (await items.json()).find((i) => i.id === extraCardIds[1]);
	const address = (path) =>
		page.waitForURL((url) => url.pathname + url.search === path);
	const step = () => page.evaluate(() => window.history.state?.idx);

	// No page load here: each one spends CI's shared auth budget.
	const nav = page.getByRole("navigation", { name: "Main" }).first();
	await nav.getByRole("link", { name: "Team", exact: true }).click();
	await address("/team");
	// The address changes before the page does. Until then the link to the page
	// still on screen replaces the entry, and Team would be gone from the history.
	await page.getByRole("heading", { level: 1, name: "Team" }).waitFor();
	await nav.getByRole("link", { name: "Tasks", exact: true }).click();
	await address("/board");
	const boardStep = await step();

	const { card, openDetails, revealed } = findCard(deleted);
	await card.getByText(deleted, { exact: true }).click();
	await revealed.waitFor({ state: "attached" });
	await openDetails.click();
	const panel = page.getByRole("dialog", { name: `Card details: ${deleted}` });
	await panel.waitFor();
	await address(`/board/card/${extraCardIds[0]}`);
	// The "Open details" button still has the focus, and its card keeps keys to
	// itself, so the search shortcut needs a click in the panel first.
	await panel.getByPlaceholder("Card title").click();

	await page.keyboard.press("ControlOrMeta+k");
	const search = page.getByRole("combobox", { name: /^Search tasks/ });
	await search.fill(other);
	await page.getByRole("option", { name: other }).click();
	const drawer = page.getByRole("dialog", { name: key, exact: true });
	await drawer.waitFor();
	await address(`/board/card/${extraCardIds[0]}?task=${key}`);

	const gone = await page.request.delete(wsApi(`/cards/${extraCardIds[0]}`), {
		headers: await csrfHeaders(),
	});
	assert.ok(gone.ok(), "deleting the card should succeed");
	await address(`/board?task=${key}`);
	assert.equal(await drawer.count(), 1, "the drawer stays open");

	await drawer.getByRole("button", { name: "Close", exact: true }).click();
	await drawer.waitFor({ state: "detached" });
	// `/board` is the address before and after the last step back.
	await page.waitForFunction(
		(idx) => window.history.state?.idx === idx,
		boardStep,
	);
	await address("/board");
	await page.goBack();
	await address("/team");

	await page.goForward();
	await address("/board");
	await page.goForward();
	await address("/board");
	await page.goForward();
	await address(`/board?task=${key}`);
	await drawer.waitFor();
});
