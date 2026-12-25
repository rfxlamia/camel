// End-to-end check of the #237 collaboration features: a signed-in person adds
// a checklist item and a comment on a card, then opens a project's timeline
// and adds and removes a one-day phase there.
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

const stamp = Date.now();
const CARD_TITLE = `E2E collab card ${stamp}`;
const PROJECT_NAME = `E2E roadmap ${stamp}`;

// The phase goes on the browser's own today, which is always in view.
const pad = (n) => String(n).padStart(2, "0");
const now = new Date();
const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

let browser;
let context;
let page;
let workspaceId;
let cardId;
let projectId;

async function csrfHeaders() {
	const cookies = await context.cookies(BASE_URL);
	const token = cookies.find((cookie) => cookie.name === "csrf_token")?.value;
	return token ? { "X-CSRF-Token": decodeURIComponent(token) } : {};
}

// Cleanup is best effort: a leftover test card or project is harmless.
const ignore = () => undefined;

const wsApi = (path) => `${BASE_URL}/api/workspaces/${workspaceId}${path}`;

async function pickWorkspace() {
	// Use the workspace the client chose; it saves it before the nav shows.
	const saved = await page.evaluate(() =>
		localStorage.getItem("activeWorkspaceId"),
	);
	if (saved && /^\d+$/.test(saved)) return Number(saved);
	const res = await page.request.get(`${BASE_URL}/api/workspaces`);
	assert.equal(res.status(), 200);
	const { workspaces } = await res.json();
	assert.equal(workspaces.length, 1, "the demo user should have one workspace");
	return workspaces[0].id;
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
	await page.getByRole("navigation", { name: "Main" }).first().waitFor();
	workspaceId = await pickWorkspace();

	const board = await page.request.get(wsApi("/board"));
	assert.equal(board.status(), 200);
	const columnId = (await board.json()).columns[0]?.id;
	assert.ok(Number.isInteger(columnId), "the board should have a column");

	const card = await page.request.post(wsApi("/cards"), {
		headers: await csrfHeaders(),
		data: { columnId, title: CARD_TITLE },
	});
	assert.equal(card.status(), 201, "creating the test card should succeed");
	cardId = (await card.json()).id;

	const project = await page.request.post(wsApi("/tracker/projects"), {
		headers: await csrfHeaders(),
		data: { name: PROJECT_NAME },
	});
	assert.equal(project.status(), 201, "creating the project should succeed");
	projectId = (await project.json()).id;
});

after(async () => {
	if (page) {
		const headers = await csrfHeaders().catch(() => ({}));
		if (cardId)
			await page.request
				.delete(wsApi(`/cards/${cardId}`), { headers })
				.catch(ignore);
		if (projectId)
			await page.request
				.delete(wsApi(`/tracker/projects/${projectId}`), { headers })
				.catch(ignore);
	}
	await browser?.close();
});

test("a card takes a checklist item and a comment", async () => {
	await page.goto(`${BASE_URL}/board`);
	const openDetails = page
		.getByRole("button", {
			name: `Open details for ${CARD_TITLE}`,
			exact: true,
		})
		.first();
	// A click on the card body slides the Open details row out at once (#279).
	// The hover reveal waits on a one-shot pointerenter, which a re-render of
	// the settling board can drop.
	const card = page
		.locator('[aria-roledescription="sortable"]', { has: openDetails })
		.first();
	await card.waitFor();
	await card.getByText(CARD_TITLE, { exact: true }).click();
	await card
		.locator("[data-card-details-reveal][data-revealed]")
		.waitFor({ state: "attached" });
	await openDetails.click();
	const panel = page.getByRole("dialog", {
		name: `Card details: ${CARD_TITLE}`,
	});
	await panel.waitFor();

	const checklist = panel.getByRole("region", { name: "Checklist" });
	await checklist
		.getByRole("textbox", { name: "Add an item" })
		.fill("Write tests");
	await checklist.getByRole("button", { name: "Add", exact: true }).click();
	await checklist.getByText("Write tests", { exact: true }).waitFor();

	const comments = panel.getByRole("region", { name: "Comments" });
	await comments
		.getByRole("textbox", { name: "Write a comment" })
		.fill("Looks good to me");
	const commentUrl = wsApi(`/cards/${cardId}/comments`);
	const posted = page.waitForResponse(
		(response) =>
			response.request().method() === "POST" && response.url() === commentUrl,
	);
	await comments.getByRole("button", { name: "Comment", exact: true }).click();
	assert.equal((await posted).status(), 201);
	await comments
		.getByRole("listitem")
		.getByText("Looks good to me", { exact: true })
		.waitFor();

	const items = await page.request.get(wsApi(`/cards/${cardId}/checklist`));
	assert.equal(items.status(), 200);
	assert.deepEqual(
		(await items.json()).items.map((item) => item.title),
		["Write tests"],
	);
	const saved = await page.request.get(commentUrl);
	assert.equal(saved.status(), 200);
	assert.deepEqual(
		(await saved.json()).comments.map((comment) => comment.body),
		["Looks good to me"],
	);
});

test("a project timeline takes a one-day phase", async () => {
	await page.goto(`${BASE_URL}/projects/${projectId}?view=timeline`);
	const view = page.getByRole("group", { name: "View" });
	await view.waitFor();
	assert.equal(
		await view
			.getByRole("button", { name: "Timeline", exact: true })
			.getAttribute("aria-pressed"),
		"true",
	);

	await page.getByRole("button", { name: "Add phase", exact: true }).click();
	const form = page.getByRole("form", { name: "Add phase" });
	await form.getByLabel("Name", { exact: true }).fill("Freeze");
	await form.getByLabel("Start date", { exact: true }).fill(today);
	await form.getByLabel("End date", { exact: true }).fill(today);
	await form.getByRole("button", { name: "Add", exact: true }).click();

	const markers = page.getByRole("list", { name: "Phases" });
	await markers.getByText("Freeze", { exact: true }).waitFor();

	// The empty-project tests below need this project without phases again.
	const list = await (
		await page.request.get(wsApi("/tracker/projects"))
	).json();
	const phase = list
		.find((project) => project.id === projectId)
		.phases.find((p) => p.name === "Freeze");
	const removed = await page.request.delete(
		wsApi(`/tracker/phases/${phase.id}`),
		{ headers: await csrfHeaders() },
	);
	assert.equal(removed.status(), 204);
});

// Distance from the middle of the free space below the toolbar to the middle
// of the empty state (positive = too low), and how far the page scrolls.
async function emptyStateLayout() {
	const heading = page.getByRole("heading", { name: "Clean slate" });
	await heading.waitFor();
	return heading.evaluate(async (node) => {
		const state = node.parentElement;
		// The rise-in animation shifts the box until it finishes.
		await Promise.all(state.getAnimations().map((a) => a.finished));
		const main = document.querySelector("main");
		const toolbar = document.querySelector(
			'[role="group"][aria-label="View"]',
		).parentElement;
		const top = toolbar.getBoundingClientRect().bottom;
		const bottom = main.getBoundingClientRect().bottom;
		const box = state.getBoundingClientRect();
		return {
			offset: (box.top + box.bottom) / 2 - (top + bottom) / 2,
			gapAbove: box.top - top,
			scroll: main.scrollHeight - main.clientHeight,
		};
	});
}

test("an empty project centres its empty state below the toolbar (#468)", async () => {
	try {
		for (const viewport of [
			{ width: 1280, height: 800 },
			{ width: 390, height: 844 },
		]) {
			await page.setViewportSize(viewport);
			await page.goto(`${BASE_URL}/projects/${projectId}?view=list`);
			const { offset, scroll } = await emptyStateLayout();
			const size = `${viewport.width}x${viewport.height}`;
			assert.ok(
				Math.abs(offset) <= 24,
				`${size}: the empty state is ${offset}px off centre`,
			);
			assert.equal(scroll, 0, `${size}: the page should not scroll`);
		}

		// Too short to fit: the page scrolls and nothing hides under the toolbar.
		await page.setViewportSize({ width: 390, height: 400 });
		await page.goto(`${BASE_URL}/projects/${projectId}?view=list`);
		const { gapAbove, scroll } = await emptyStateLayout();
		assert.ok(scroll > 0, "a short page should scroll");
		assert.ok(gapAbove >= 0, "the empty state should start below the toolbar");
	} finally {
		await page.setViewportSize({ width: 1280, height: 800 });
	}
});

test("the floating button leaves Create reachable in an empty project (#468)", async () => {
	const config = /\/api\/.*intake.*config/i;
	// The button only renders where ticket intake is configured.
	await page.route(config, (route) =>
		route.fulfill({ json: { enabled: true } }),
	);
	try {
		await page.setViewportSize({ width: 390, height: 664 });
		await page.goto(`${BASE_URL}/projects/${projectId}?view=list`);
		await page.getByRole("button", { name: "Report issue" }).waitFor();
		await page.getByRole("button", { name: "Add phase", exact: true }).click();
		const create = page.getByRole("button", { name: "Create", exact: true });
		await create.waitFor();
		const onTop = await create.evaluate((button) => {
			const main = document.querySelector("main");
			main.scrollTop = main.scrollHeight;
			const box = button.getBoundingClientRect();
			const hit = document.elementFromPoint(
				(box.left + box.right) / 2,
				(box.top + box.bottom) / 2,
			);
			return button.contains(hit)
				? "Create"
				: (hit?.closest("button")?.getAttribute("aria-label") ?? hit?.tagName);
		});
		assert.equal(onTop, "Create", "a tap on Create should reach it");
	} finally {
		await page.unroute(config);
		await page.setViewportSize({ width: 1280, height: 800 });
	}
});
