// End-to-end check of #283: the Kanban Board's card filters. Picking a label
// hides the other cards, Due this week keeps cards due from today through
// Sunday, the active filters show as removable badges, and when nothing
// matches the Board says so until Clear all brings every card back.
// Also checks #479: the workspace entry is called Tasks, an old card link
// opens it, and a project filter holds across Board, List and Timeline.
// And #480: a project's own Board shares the workspace's columns and moves.
// And #490: tasks without a column show in every view of workspace Tasks.
// And #530, #521: the open Filters panel keeps itself and the focus.
//
// Needs a running Camel (client + server) with the seeded demo account able to
// sign in, as the UI screenshots workflow sets up, and DATABASE_URL for that
// stack's own database: only old tasks have no column, so the #480 and #490
// tests take it from their own tasks directly.
// Usage: BASE_URL=http://127.0.0.1:5173 DATABASE_URL=... npm run test:e2e

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import pg from "pg";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const USERNAME = process.env.DEMO_USERNAME ?? "demo";
const PASSWORD = process.env.DEMO_PASSWORD ?? "password";

const STAMP = Date.now();
const LABEL_NAME = `E2E filter ${STAMP}`;
const LABELED_TITLE = `E2E labeled card ${STAMP}`;
const DUE_TITLE = `E2E due today card ${STAMP}`;
const PROJECT_NAME = `E2E filter project ${STAMP}`;

let browser;
let context;
let page;
let workspaceId;
let projectId;
let timezone;
/** The open column the test cards start in. */
let columnId;
/** Sign-in field shapes, read on the login page before signing in (#362). */
let signInFields;
const cardIds = [];

async function csrfHeaders() {
	const cookies = await context.cookies(BASE_URL);
	const token = cookies.find((cookie) => cookie.name === "csrf_token")?.value;
	return token ? { "X-CSRF-Token": decodeURIComponent(token) } : {};
}

const wsApi = (path) => `${BASE_URL}/api/workspaces/${workspaceId}${path}`;

/** The active workspace and its timezone (UTC when none is set). */
async function pickWorkspace() {
	const saved = await page.evaluate(() =>
		localStorage.getItem("activeWorkspaceId"),
	);
	const res = await page.request.get(`${BASE_URL}/api/workspaces`);
	assert.equal(res.status(), 200);
	const { workspaces } = await res.json();
	const workspace =
		workspaces.find((ws) => String(ws.id) === saved) ?? workspaces[0];
	return { id: workspace.id, timezone: workspace.timezone ?? "UTC" };
}

/** Today's date (YYYY-MM-DD) in the workspace's timezone. */
function todayIn(timezone) {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: timezone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date());
}

async function createCard(data) {
	const res = await page.request.post(wsApi("/cards"), {
		headers: await csrfHeaders(),
		data,
	});
	assert.equal(res.status(), 201, `creating "${data.title}" should succeed`);
	cardIds.push((await res.json()).id);
}

async function json(path) {
	const res = await page.request.get(wsApi(path));
	assert.equal(res.status(), 200, `GET ${path} should succeed`);
	return res.json();
}

/**
 * Creates a task and takes its column away. That sends no event, so an open
 * page still has it in its column. Returns its key.
 */
async function createUnplaced(data) {
	await createCard({ columnId, ...data });
	const id = cardIds.at(-1);
	const { key } = (await json("/work-items")).find((item) => item.id === id);
	const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
	await db.connect();
	try {
		const { rowCount } = await db.query(
			"UPDATE cards SET column_id = NULL WHERE id = $1 AND title = $2",
			[id, data.title],
		);
		assert.equal(rowCount, 1, "one task should lose its column");
	} finally {
		await db.end();
	}
	// Not a card any more: `deleteTask` removes it.
	cardIds.pop();
	return key;
}

const deleteTask = async (key) =>
	page.request
		.delete(wsApi(`/work-items/${key}`), {
			headers: await csrfHeaders(),
			data: {},
		})
		.catch(() => undefined);

/** Collects the page's writes to tasks; `stop` ends it. */
function logTaskWrites() {
	const writes = [];
	const log = (request) => {
		const { pathname } = new URL(request.url());
		if (
			request.method() !== "GET" &&
			/\/(cards|work-items|tracker\/items)(\/|$)/.test(pathname)
		)
			writes.push(`${request.method()} ${pathname}`);
	};
	page.on("request", log);
	return { writes, stop: () => page.off("request", log) };
}

const region = (name) => page.getByRole("region", { name, exact: true });
const inColumn = (column, title) =>
	region(column).getByText(title, { exact: true });

const filterTrigger = () => page.getByRole("button", { name: /^Filters/ });
// The filters sit behind the toolbar's Filters trigger; open it when closed.
async function filters() {
	if ((await filterTrigger().getAttribute("aria-expanded")) !== "true")
		await filterTrigger().click();
	return page.getByRole("group", { name: "Filter cards" });
}
const labelChip = async () =>
	(await filters())
		.getByRole("group", { name: "Label", exact: true })
		.getByRole("button", { name: LABEL_NAME, exact: true });
const activeFilters = () => page.getByRole("group", { name: "Active filters" });
const labelBadge = () =>
	activeFilters().getByRole("button", {
		name: `Remove filter Label: ${LABEL_NAME}`,
	});
const projectChip = async () =>
	(await filters())
		.getByRole("group", { name: "Project", exact: true })
		.getByRole("button", { name: PROJECT_NAME, exact: true });
const projectBadge = () =>
	activeFilters().getByRole("button", {
		name: `Remove filter Project: ${PROJECT_NAME}`,
	});
const tasksHeading = () =>
	page.getByRole("heading", { level: 1, name: "Tasks", exact: true });
const cardTitle = (title) => page.getByText(title, { exact: true });
const shown = (title) => cardTitle(title).waitFor({ timeout: 15_000 });
const hidden = (title) =>
	cardTitle(title).waitFor({ state: "detached", timeout: 15_000 });

before(async () => {
	browser = await chromium.launch();
	context = await browser.newContext({
		viewport: { width: 1440, height: 900 },
	});
	page = await context.newPage();
	await page.goto(`${BASE_URL}/login`);
	await page.getByPlaceholder("Username").waitFor();
	signInFields = await page.evaluate(async () => {
		await Promise.all(
			document
				.getAnimations()
				.filter((a) => a.effect?.getTiming().iterations !== Infinity)
				.map((a) => a.finished.catch(() => undefined)),
		);
		const username = document.querySelector('input[placeholder="Username"]');
		const password = document.querySelector('input[placeholder="Password"]');
		const toggle = document.querySelector('button[aria-label="Show password"]');
		if (!username || !password || !toggle) return null;
		const box = (el) => el.getBoundingClientRect();
		const field = (el) => ({
			radius: getComputedStyle(el).borderTopLeftRadius,
			height: el.offsetHeight,
		});
		return {
			username: field(username),
			password: field(password),
			passwordBox: box(password).toJSON(),
			toggleBox: box(toggle).toJSON(),
		};
	});
	await page.getByPlaceholder("Username").fill(USERNAME);
	await page.getByPlaceholder("Password").fill(PASSWORD);
	await page.getByRole("button", { name: "Sign in", exact: true }).click();
	await page.waitForURL((url) => url.pathname.startsWith("/board"), {
		timeout: 30_000,
	});
	await page.getByRole("navigation", { name: "Main" }).first().waitFor();
	const workspace = await pickWorkspace();
	workspaceId = workspace.id;
	timezone = workspace.timezone;

	const board = await page.request.get(wsApi("/board"));
	assert.equal(board.status(), 200);
	columnId = (await board.json()).columns.find((c) => !c.isDone)?.id;
	assert.ok(Number.isInteger(columnId), "the board should have an open column");

	const label = await page.request.post(wsApi("/tracker/vocabularies"), {
		headers: await csrfHeaders(),
		data: { kind: "label", name: LABEL_NAME, position: 9999 },
	});
	assert.equal(label.status(), 201, "creating the test label should succeed");
	const labelId = (await label.json()).id;

	const project = await page.request.post(wsApi("/tracker/projects"), {
		headers: await csrfHeaders(),
		data: { name: PROJECT_NAME },
	});
	assert.equal(project.status(), 201, "creating the project should succeed");
	projectId = (await project.json()).id;

	await createCard({
		columnId,
		title: LABELED_TITLE,
		labelIds: [labelId],
		projectId,
	});
	await createCard({
		columnId,
		title: DUE_TITLE,
		dueDate: todayIn(timezone),
	});

	// A fresh load of an old card link; the first test takes it from here.
	await page.goto(`${BASE_URL}/board/card/${cardIds[0]}`);
	await shown(LABELED_TITLE);
	await shown(DUE_TITLE);
});

after(async () => {
	for (const id of cardIds) {
		await page.request
			.delete(wsApi(`/cards/${id}`), { headers: await csrfHeaders() })
			.catch(() => undefined);
	}
	if (projectId) {
		await page.request
			.delete(wsApi(`/tracker/projects/${projectId}`), {
				headers: await csrfHeaders(),
			})
			.catch(() => undefined);
	}
	await browser?.close();
});

test("an old card link opens Tasks with the card, and closing it lands on Tasks (#479)", async () => {
	const panel = page.getByRole("dialog", {
		name: `Card details: ${LABELED_TITLE}`,
		exact: true,
	});
	const closePanel = () =>
		panel.getByRole("button", { name: "Close panel" }).click();
	try {
		await panel.waitFor();
		await tasksHeading().waitFor();
		const nav = page.getByRole("navigation", { name: "Main" }).first();
		await nav.getByRole("link", { name: "Tasks", exact: true }).waitFor();
		assert.equal(
			await nav.getByRole("link", { name: "Board", exact: true }).count(),
			0,
			"no sidebar entry is called Board",
		);
		await closePanel();
		await panel.waitFor({ state: "detached" });
		assert.equal(new URL(page.url()).pathname, "/board");
		await tasksHeading().waitFor();
		await shown(LABELED_TITLE);
		await shown(DUE_TITLE);
	} finally {
		// An open panel covers the page, which would fail every later test.
		if (await panel.isVisible()) await closePanel();
	}
});

test("a label filter shows only that label's cards and a removable badge", async () => {
	await (await labelChip()).click();
	await hidden(DUE_TITLE);
	await shown(LABELED_TITLE);
	await labelBadge().waitFor();
});

test("Due this week, then no matches, then Clear all restores the board", async () => {
	await labelBadge().waitFor();
	await labelBadge().click();
	await labelBadge().waitFor({ state: "detached" });
	await shown(DUE_TITLE);

	await (await filters())
		.getByRole("button", { name: "Due this week" })
		.click();
	await hidden(LABELED_TITLE);
	await shown(DUE_TITLE);

	await (await labelChip()).click();
	await page
		.getByText("No cards match these filters.")
		.waitFor({ timeout: 15_000 });
	await hidden(DUE_TITLE);
	await hidden(LABELED_TITLE);
	assert.ok(
		(await page.getByText("No matching cards").count()) > 0,
		"columns with cards should say no cards match",
	);

	// The open Filters panel is a popover and covers Clear all; dismiss it first.
	await page.keyboard.press("Escape");
	await page
		.getByRole("group", { name: "Filter cards" })
		.waitFor({ state: "detached" });
	// Escape focused the trigger; move focus away so the assertion below
	// proves that Clear all itself returns focus to it.
	const clearAll = activeFilters().getByRole("button", { name: "Clear all" });
	await clearAll.focus();
	await clearAll.click();
	await shown(LABELED_TITLE);
	await shown(DUE_TITLE);
	assert.equal(
		await page.getByText("No cards match these filters.").count(),
		0,
	);
	assert.equal(
		await page.evaluate(() =>
			document.activeElement?.getAttribute("aria-label"),
		),
		"Filters",
		"focus should land on the Filters trigger",
	);
});

// #362: shared form controls. One radius and height per variant in each
// theme, theme switches that keep the Board's state, and nothing clipped on a
// phone. Runs last: test A leaves the label filter on.
const THEMES = [
	{
		theme: "pastel",
		mode: "light",
		field: "12px",
		chip: "9999px",
		toolbar: "9999px",
	},
	{ theme: "apple", mode: "light", field: "8px", chip: "8px", toolbar: "8px" },
	{ theme: "apple", mode: "dark", field: "8px", chip: "8px", toolbar: "8px" },
];
const settingsDialog = () => page.getByRole("dialog", { name: "Settings" });

async function openSettings() {
	const header = page.getByRole("banner");
	await header.waitFor();
	const menu = header.getByRole("button", { name: "Open menu", exact: true });
	if (await menu.isVisible()) await menu.click();
	await page
		.getByRole("button", { name: "Settings", exact: true })
		.first()
		.click();
	await settingsDialog().waitFor();
}

async function openMembers() {
	await openSettings();
	const dialog = settingsDialog();
	await dialog.getByRole("button", { name: "Members", exact: true }).click();
	await dialog.getByRole("textbox", { name: "Username" }).waitFor();
	// CI seeds the teammate Sinta Dewi, so the owner sees a compact role select.
	await dialog
		.getByRole("combobox", { name: "Role for Sinta Dewi" })
		.waitFor({ timeout: 15_000 });
	return dialog;
}

async function closeSettings() {
	await settingsDialog()
		.getByRole("button", { name: "Close settings" })
		.click();
	await settingsDialog().waitFor({ state: "detached" });
}

async function pickTheme({ theme, mode }) {
	await openSettings();
	const dialog = settingsDialog();
	await dialog.getByRole("button", { name: "Appearance", exact: true }).click();
	await dialog
		.getByRole("radio", { name: theme === "apple" ? "Apple" : "Pastel" })
		.check();
	if (theme === "apple")
		await dialog
			.getByRole("radio", { name: mode === "dark" ? "Dark" : "Light" })
			.check();
	await page.waitForFunction(
		([t, m]) =>
			document.documentElement.dataset.theme === t &&
			document.documentElement.dataset.colorMode === m,
		[theme, mode],
	);
	await closeSettings();
}

const shape = (locator) =>
	locator.evaluate((el) => {
		const style = getComputedStyle(el);
		return {
			radius: style.borderTopLeftRadius,
			// Layout height ignores the scale-in transform of popovers and dialogs.
			height: el.offsetHeight,
		};
	});

/** Waits until the element stops moving (popovers scale in), then its box. */
async function settledBox(locator) {
	let last = await locator.boundingBox();
	for (let i = 0; i < 20; i += 1) {
		await page.waitForTimeout(50);
		const next = await locator.boundingBox();
		if (next && last && next.x === last.x && next.width === last.width)
			return next;
		last = next;
	}
	return last;
}

test("theme switches keep shared control shapes and the Board's state (#362)", async () => {
	await (await labelChip()).click();
	await labelBadge().waitFor();
	await page.keyboard.press("Escape");
	await page
		.getByRole("group", { name: "Filter cards" })
		.waitFor({ state: "detached" });
	const pathname = await page.evaluate(() => {
		document
			.querySelector('[aria-label="Active filters"]')
			?.setAttribute("data-e2e-keep", "filters");
		document.querySelector("main > *")?.setAttribute("data-e2e-keep", "main");
		return location.pathname;
	});

	for (const expected of THEMES) {
		const label = `${expected.theme}/${expected.mode}`;
		await pickTheme(expected);

		const dialog = await openMembers();
		const username = await shape(
			dialog.getByRole("textbox", { name: "Username" }),
		);
		const role = await shape(
			dialog.getByRole("combobox", { name: "Role", exact: true }),
		);
		const compact = await shape(
			dialog.getByRole("combobox", { name: "Role for Sinta Dewi" }),
		);
		for (const [name, s] of [
			["Username", username],
			["Role", role],
			["Role for Sinta Dewi", compact],
		])
			assert.equal(s.radius, expected.field, `${label}: ${name} radius`);
		assert.equal(username.height, 40, `${label}: default field height`);
		assert.equal(role.height, 40, `${label}: default select height`);
		assert.equal(compact.height, 36, `${label}: compact select height`);
		const invite = await shape(
			dialog.getByRole("button", { name: "Invite", exact: true }),
		);
		assert.equal(invite.height, 40, `${label}: Invite matches the field row`);
		await closeSettings();

		const panel = await filters();
		const due = await shape(
			panel.getByRole("button", { name: "Due this week" }),
		);
		const chip = await shape(await labelChip());
		for (const [name, s] of [
			["Due this week", due],
			["label chip", chip],
		]) {
			assert.equal(s.radius, expected.chip, `${label}: ${name} radius`);
			assert.equal(s.height, 28, `${label}: ${name} height`);
		}
		assert.equal(
			await (await labelChip()).getAttribute("aria-pressed"),
			"true",
			`${label}: the label chip should stay selected`,
		);
		await page.keyboard.press("Escape");
		await panel.waitFor({ state: "detached" });
	}

	assert.equal(await page.evaluate(() => location.pathname), pathname);
	await labelBadge().waitFor();
	assert.equal(
		await page.locator('[data-e2e-keep="filters"]').count(),
		1,
		"the active filters should not remount on a theme switch",
	);
	assert.equal(
		await page.locator('[data-e2e-keep="main"]').count(),
		1,
		"the page should not remount on a theme switch",
	);
	await shown(LABELED_TITLE);
	await hidden(DUE_TITLE);
});

test("shared controls stay inside a 375px screen (#362)", async () => {
	await page.setViewportSize({ width: 375, height: 800 });
	try {
		const inside = (box, name) => {
			assert.ok(box, `${name} should be visible`);
			assert.ok(
				box.x >= 0 && box.x + box.width <= 375 + 0.5,
				`${name} should fit 375px (x ${box.x}, width ${box.width})`,
			);
		};

		const dialog = await openMembers();
		for (const [name, locator] of [
			["Username", dialog.getByRole("textbox", { name: "Username" })],
			["Role", dialog.getByRole("combobox", { name: "Role", exact: true })],
			[
				"Role for Sinta Dewi",
				dialog.getByRole("combobox", { name: "Role for Sinta Dewi" }),
			],
			["Invite", dialog.getByRole("button", { name: "Invite", exact: true })],
		]) {
			await locator.scrollIntoViewIfNeeded();
			inside(await settledBox(locator), name);
		}
		// The member row: every action stays inside the row, and the name keeps room.
		const row = dialog.getByRole("listitem").filter({
			has: page.getByRole("combobox", { name: "Role for Sinta Dewi" }),
		});
		assert.equal(await row.count(), 1, "one member row for Sinta Dewi");
		await row.scrollIntoViewIfNeeded();
		const rowBox = await settledBox(row);
		assert.ok(rowBox, "Sinta Dewi's row should be visible");
		for (const [name, locator] of [
			["Role for Sinta Dewi", row.getByRole("combobox")],
			["Make owner", row.getByRole("button", { name: "Make owner" })],
			["Remove", row.getByRole("button", { name: "Remove" })],
		]) {
			await locator.waitFor();
			const box = await settledBox(locator);
			inside(box, name);
			assert.ok(
				box.x >= rowBox.x - 0.5 &&
					box.x + box.width <= rowBox.x + rowBox.width + 0.5 &&
					box.y >= rowBox.y - 0.5 &&
					box.y + box.height <= rowBox.y + rowBox.height + 0.5,
				`${name} should sit inside its member row`,
			);
		}
		const nameBox = await row
			.getByText("Sinta Dewi", { exact: true })
			.boundingBox();
		assert.ok(
			nameBox && nameBox.width >= 40,
			`the member name should keep room (width ${nameBox?.width})`,
		);

		const overflow = await dialog
			.getByRole("textbox", { name: "Username" })
			.evaluate((el) => {
				let pane = el.parentElement;
				while (pane && getComputedStyle(pane).overflowY !== "auto")
					pane = pane.parentElement;
				return {
					pane: pane ? pane.scrollWidth - pane.clientWidth : null,
					page: document.documentElement.scrollWidth,
				};
			});
		assert.ok(
			overflow.pane !== null && overflow.pane <= 0,
			"the Settings pane should not scroll sideways",
		);
		assert.ok(overflow.page <= 375, "the page should not scroll sideways");
		await closeSettings();

		const panel = await filters();
		const chips = panel.getByRole("button");
		await chips.first().waitFor();
		for (let i = 0; i < (await chips.count()); i += 1) {
			const chip = chips.nth(i);
			if (!(await chip.isVisible())) continue;
			inside(await settledBox(chip), `filter chip ${i + 1}`);
		}
		await page.keyboard.press("Escape");
	} finally {
		await page.setViewportSize({ width: 1440, height: 900 });
	}
});

// #362 wave 2: Settings Profile and My Work (toolbar, new-task pickers) use
// the shared controls. Client-side navigation only: each full page load calls
// /api/auth/me, which shares the run's auth rate limit.
const mainNav = () => page.getByRole("navigation", { name: "Main" }).first();

async function gotoMyWork() {
	await mainNav()
		.getByRole("link", { name: /^My Work\b/ })
		.click();
	const search = page.getByRole("searchbox", { name: "Search My Work" });
	await search.waitFor();
	return search;
}

async function gotoBoard() {
	await mainNav().getByRole("link", { name: "Tasks", exact: true }).click();
	// A project page has Filters too, so wait until it is really gone.
	await tasksHeading().waitFor();
	await page.getByRole("button", { name: /^Filters/ }).waitFor();
}

test("Settings Profile and My Work controls share shapes in every theme (#362)", async () => {
	for (const expected of THEMES) {
		const label = `${expected.theme}/${expected.mode}`;
		await pickTheme(expected);

		await openSettings();
		const dialog = settingsDialog();
		await dialog.getByRole("button", { name: "Profile", exact: true }).click();
		const name = await shape(
			dialog.getByRole("textbox", { name: "Display name" }),
		);
		assert.equal(name.radius, expected.field, `${label}: Display name radius`);
		assert.equal(name.height, 40, `${label}: Display name height`);
		await closeSettings();

		const search = await gotoMyWork();
		for (const [what, locator] of [
			["search", search],
			[
				"workspace filter",
				page.getByRole("combobox", { name: "Filter by workspace" }),
			],
			[
				"source filter",
				page.getByRole("combobox", { name: "Filter by source" }),
			],
		]) {
			const s = await shape(locator);
			assert.equal(
				s.radius,
				expected.toolbar,
				`${label}: My Work ${what} radius`,
			);
			assert.equal(s.height, 36, `${label}: My Work ${what} height`);
		}

		await page.getByRole("button", { name: "New task", exact: true }).click();
		const newTask = page.getByRole("dialog", { name: "New task" });
		const workspace = await shape(
			newTask.getByRole("combobox", { name: "Workspace", exact: true }),
		);
		assert.equal(
			workspace.radius,
			expected.field,
			`${label}: new-task Workspace radius`,
		);
		assert.equal(workspace.height, 36, `${label}: new-task Workspace height`);
		await newTask.getByRole("button", { name: "Close dialog" }).click();
		await newTask.waitFor({ state: "detached" });
		await gotoBoard();
	}

	const search = await gotoMyWork();
	await page.setViewportSize({ width: 375, height: 800 });
	try {
		for (const [what, locator] of [
			["search", search],
			[
				"workspace filter",
				page.getByRole("combobox", { name: "Filter by workspace" }),
			],
			[
				"source filter",
				page.getByRole("combobox", { name: "Filter by source" }),
			],
		]) {
			await locator.scrollIntoViewIfNeeded();
			const box = await settledBox(locator);
			assert.ok(box, `My Work ${what} should be visible at 375px`);
			assert.ok(
				box.x >= 0 && box.x + box.width <= 375 + 0.5,
				`My Work ${what} should fit 375px (x ${box.x}, width ${box.width})`,
			);
		}
		assert.ok(
			(await page.evaluate(() => document.documentElement.scrollWidth)) <= 375,
			"My Work should not scroll sideways at 375px",
		);
	} finally {
		await page.setViewportSize({ width: 1440, height: 900 });
	}
	await gotoBoard();
});

// #362 wave 3: Board column settings, the Board composer and the card
// panel use the shared controls. Client-side only, like the wave 2 test.
async function openCardPanel(title) {
	const openDetails = page
		.getByRole("button", { name: `Open details for ${title}`, exact: true })
		.first();
	const card = page
		.locator('[aria-roledescription="sortable"]', { has: openDetails })
		.first();
	await card.waitFor();
	const revealed = card.locator("[data-card-details-reveal][data-revealed]");
	// The title click toggles the details row; only click while it is closed.
	if ((await revealed.count()) === 0)
		await card.getByText(title, { exact: true }).click();
	await revealed.waitFor({ state: "attached" });
	await openDetails.click();
	const panel = page.getByRole("dialog", { name: `Card details: ${title}` });
	await panel.waitFor();
	return panel;
}

test("Board column settings, New task and card panel controls share shapes in every theme (#362)", async () => {
	for (const expected of THEMES) {
		const label = `${expected.theme}/${expected.mode}`;
		await pickTheme(expected);

		const editColumn = page
			.getByRole("button", { name: /^Edit .+ column$/ })
			.first();
		const column = page.locator("section", { has: editColumn }).first();
		await editColumn.click();
		const columnName = column.getByRole("textbox", {
			name: "Column name",
			exact: true,
		});
		await columnName.waitFor();
		for (const [what, locator] of [
			["Column name", columnName],
			["Status", column.getByRole("combobox", { name: "Status", exact: true })],
		]) {
			const s = await shape(locator);
			assert.equal(s.radius, expected.field, `${label}: column ${what} radius`);
			assert.equal(s.height, 36, `${label}: column ${what} height`);
		}
		await editColumn.click();
		await columnName.waitFor({ state: "detached" });

		await page.getByRole("button", { name: "New task", exact: true }).click();
		const editor = page.getByRole("combobox", {
			name: "Task title",
			exact: true,
		});
		await editor.waitFor();
		await page.getByText("Creates in Backlog", { exact: true }).waitFor();
		assert.ok(
			await editor.evaluate((el) => el === document.activeElement),
			`${label}: task title focused`,
		);
		assert.equal(
			await page.getByRole("combobox", { name: "Column", exact: true }).count(),
			0,
		);
		await page.getByRole("button", { name: "Cancel", exact: true }).click();
		await editor.waitFor({ state: "detached" });

		const panel = await openCardPanel(LABELED_TITLE);
		const title = await shape(
			panel.getByRole("textbox", { name: "Title", exact: true }),
		);
		assert.equal(title.radius, expected.field, `${label}: card Title radius`);
		assert.equal(title.height, 40, `${label}: card Title height`);
		const date = await shape(panel.locator('input[type="date"]').first());
		assert.equal(date.radius, expected.field, `${label}: card date radius`);
		assert.equal(date.height, 36, `${label}: card date height`);
		await panel.getByRole("button", { name: "Close panel" }).click();
		await panel.waitFor({ state: "detached" });
	}
});

// #362 wave 4: both List controls use the shared toolbar variant.
test("List uses one grouping control without local search in every theme (#362)", async () => {
	for (const expected of THEMES) {
		const label = `${expected.theme}/${expected.mode}`;
		await pickTheme(expected);

		await gotoBoard();
		await page.getByRole("tab", { name: "List", exact: true }).click();
		assert.equal(
			await page
				.getByRole("searchbox", { name: "Search tasks", exact: true })
				.count(),
			0,
		);

		const group = page.getByRole("combobox", { name: "Group by" });
		const trigger = await shape(group);
		assert.equal(trigger.radius, expected.toolbar, `${label}: Group by radius`);
		assert.equal(trigger.height, 36, `${label}: Group by height`);
		await page.getByRole("tab", { name: "Board", exact: true }).click();
	}
});

// #433: the React migration smoke script now reaches the List through the
// Board view tabs, so the chosen tab must stick when you leave the Board and
// come back. Client-side navigation only (auth rate limit, see above).
test("Board view tabs keep the chosen List or Board view across navigation (#433)", async () => {
	const viewTab = (name) => page.getByRole("tab", { name, exact: true });
	const selected = async (name) =>
		(await viewTab(name).getAttribute("aria-selected")) === "true";
	const openBoard = async (expected) => {
		await mainNav().getByRole("link", { name: "Tasks", exact: true }).click();
		await page.waitForFunction(
			(name) =>
				[...document.querySelectorAll('[role="tab"]')].some(
					(tab) =>
						tab.textContent?.trim() === name &&
						tab.getAttribute("aria-selected") === "true",
				),
			expected,
		);
	};

	await gotoBoard();
	await viewTab("List").click();
	await page.getByTestId("list-view").waitFor();
	assert.ok(await selected("List"), "List tab selected after click");

	await gotoMyWork();
	await openBoard("List");
	assert.ok(await selected("List"), "List tab kept after navigation");
	assert.equal(await selected("Board"), false);

	await viewTab("Timeline").click();
	await page.getByTestId("board-timeline").waitFor();
	await gotoMyWork();
	await openBoard("Timeline");
	assert.ok(await selected("Timeline"), "Timeline tab kept after navigation");

	await viewTab("Board").click();
	await page.getByRole("button", { name: /^Filters/ }).waitFor();
	await gotoMyWork();
	await openBoard("Board");
	assert.ok(await selected("Board"), "Board tab kept after navigation");
});

// #479: the labelled card is in the project, the due card is in none.
// Client-side navigation only, like the tests above.
test("a project filter holds across Board, List and Timeline (#479)", async () => {
	const viewTab = (name) => page.getByRole("tab", { name, exact: true });
	await gotoBoard();
	await shown(LABELED_TITLE);
	await shown(DUE_TITLE);
	try {
		await (await projectChip()).click();
		await projectBadge().waitFor();
		await page.keyboard.press("Escape");
		for (const [name, content] of [
			["Board", page.getByRole("button", { name: /^Edit .+ column$/ }).first()],
			["List", page.getByTestId("list-view")],
			["Timeline", page.getByTestId("board-timeline")],
		]) {
			await viewTab(name).click();
			await content.waitFor();
			// The project's card first: List is empty until its rows arrive.
			await shown(LABELED_TITLE);
			await hidden(DUE_TITLE);
			await projectBadge().waitFor();
			await tasksHeading().waitFor();
		}
	} finally {
		await viewTab("Board").click();
		if (await projectBadge().isVisible()) await projectBadge().click();
	}
	await shown(DUE_TITLE);
	await shown(LABELED_TITLE);
});

// #530, #521: only a real browser moves focus for a press on plain text.
test("the Filters panel survives a press on its text and a deleted project's focused chip (#530, #521)", async () => {
	const name = `E2E deleted project ${STAMP}`;
	const panel = page.getByRole("group", { name: "Filter cards" });
	const focusInPanel = () =>
		panel.evaluate((el) => el.contains(document.activeElement));
	let doomedId;
	const deleteDoomed = async () =>
		page.request.delete(wsApi(`/tracker/projects/${doomedId}`), {
			headers: await csrfHeaders(),
		});
	await gotoBoard();
	try {
		await filters();
		await panel.getByText("Label", { exact: true }).first().click();
		assert.ok(await panel.isVisible(), "a press on a heading keeps it open");
		assert.ok(await focusInPanel(), "focus stays in the panel");
		await panel.click({ position: { x: 4, y: 40 } });
		assert.ok(await panel.isVisible(), "a press on padding keeps it open");

		const created = await page.request.post(wsApi("/tracker/projects"), {
			headers: await csrfHeaders(),
			data: { name },
		});
		assert.equal(created.status(), 201, "creating the project should succeed");
		doomedId = (await created.json()).id;
		const chip = panel.getByRole("button", { name, exact: true });
		await chip.waitFor({ timeout: 15_000 });
		await chip.focus();
		const deleted = await deleteDoomed();
		assert.ok(deleted.ok(), "deleting the project should succeed");
		doomedId = undefined;
		await chip.waitFor({ state: "detached", timeout: 15_000 });
		assert.ok(await panel.isVisible(), "the panel stays open");
		assert.ok(
			await filterTrigger().evaluate((el) => el === document.activeElement),
			"focus moves to the Filters trigger",
		);

		// Tabbing out (backwards, from the trigger) still closes it.
		await page.keyboard.press("Shift+Tab");
		await panel.waitFor({ state: "detached" });
	} finally {
		if (doomedId) await deleteDoomed().catch(() => undefined);
		if (await panel.isVisible()) await page.keyboard.press("Escape");
	}
});

// #490: a task without a column shows in every view of workspace Tasks, follows
// the filters there, and stays without one. Inside-the-app navigation only.
test("tasks without a column show in Board, List and Timeline, and looking places none (#490)", async () => {
	const DATED = `E2E dated without column ${STAMP}`;
	const PLAIN = `E2E plain without column ${STAMP}`;
	const viewTab = (name) => page.getByRole("tab", { name, exact: true });
	const list = page.getByTestId("list-view");
	const timeline = page.getByTestId("board-timeline");
	const bar = timeline
		.getByRole("group", { name: "Unplaced", exact: true })
		.getByRole("button", { name: new RegExp(`^${DATED}: `) });
	/** Where each view shows the dated and the plain task. */
	const places = {
		Board: [inColumn("Unplaced", DATED), inColumn("Unplaced", PLAIN)],
		Timeline: [
			bar,
			region("Unscheduled").getByRole("button", { name: PLAIN, exact: true }),
		],
		List: [
			list.getByText(DATED, { exact: true }),
			list.getByText(PLAIN, { exact: true }),
		],
	};
	const closeFilters = async () => {
		await page.keyboard.press("Escape");
		await page
			.getByRole("group", { name: "Filter cards" })
			.waitFor({ state: "detached" });
	};
	const keys = [];
	const rows = async () =>
		(await json("/work-items"))
			.filter(({ key }) => keys.includes(key))
			.map(({ key, columnId, position, version, status }) => ({
				key,
				columnId: columnId ?? null,
				position,
				version,
				status: status.name,
			}));

	assert.ok(process.env.DATABASE_URL, "this test needs DATABASE_URL");
	await gotoBoard();
	const label = (await json("/tracker/vocabularies?kind=label")).find(
		({ name }) => name === LABEL_NAME,
	);
	let log;
	try {
		keys.push(
			await createUnplaced({ title: DATED, projectId, labelIds: [label.id] }),
		);
		keys.push(await createUnplaced({ title: PLAIN }));
		const dated = await page.request.patch(wsApi(`/work-items/${keys[0]}`), {
			headers: await csrfHeaders(),
			data: { version: 1, endDate: todayIn(timezone) },
		});
		assert.equal(dated.status(), 200, "dating the task should succeed");
		// Losing a column sent no event, so come back to a Tasks that loads anew.
		await gotoMyWork();
		await gotoBoard();
		const before = await rows();
		assert.deepEqual(
			before.map((row) => row.columnId),
			[null, null],
		);
		log = logTaskWrites();

		for (const [view, both] of Object.entries(places)) {
			await viewTab(view).click();
			for (const task of both) await task.waitFor();
			if (view !== "Board") continue;
			assert.equal(
				await page.locator("main section h2").first().textContent(),
				"Unplaced",
			);
			assert.equal(
				await region("Unplaced")
					.locator('[aria-roledescription="sortable"]')
					.count(),
				0,
				"a task without a column should not be draggable",
			);
		}

		for (const chip of [
			labelChip,
			projectChip,
			async () =>
				(await filters()).getByRole("button", { name: "Due this week" }),
		]) {
			await (await chip()).click();
			await closeFilters();
			for (const [view, [match, other]] of Object.entries(places)) {
				await viewTab(view).click();
				await match.waitFor();
				await other.waitFor({ state: "detached" });
			}
			await activeFilters().getByRole("button", { name: "Clear all" }).click();
		}

		await viewTab("Timeline").click();
		await bar.click();
		await page.waitForURL((url) => url.searchParams.get("task") === keys[0]);
		await page.goBack();
		await bar.waitFor();

		assert.deepEqual(log.writes, [], "looking around should save nothing");
		assert.deepEqual(await rows(), before);
	} finally {
		log?.stop();
		for (const key of keys) await deleteTask(key);
		// Leave Tasks as the next test expects it: Board view, no filter.
		await page.keyboard.press("Escape");
		await gotoBoard();
		await viewTab("Board").click();
		const clear = page.getByRole("button", { name: "Clear all", exact: true });
		if (await clear.isVisible()) await clear.click();
	}
	await shown(LABELED_TITLE);
	await region("Unplaced").waitFor({ state: "detached" });
});

// #480: a project's Board is the workspace Board limited to that project. Same
// columns, same moves, and nothing but a move ever places a task. Inside-the-app
// navigation only, like the tests above.
test("a project Board shares columns and moves with Tasks, and places nothing by itself (#480)", async () => {
	const SECOND_TITLE = `E2E second project card ${STAMP}`;
	const UNPLACED_TITLE = `E2E unplaced task ${STAMP}`;
	const viewButton = (name) =>
		page
			.getByRole("group", { name: "View", exact: true })
			.getByRole("button", { name, exact: true });
	const pressed = (name) =>
		page.waitForFunction(
			(label) =>
				[
					...document.querySelectorAll(
						'[role="group"][aria-label="View"] button',
					),
				].some(
					(button) =>
						button.textContent === label &&
						button.getAttribute("aria-pressed") === "true",
				),
			name,
		);
	const goInApp = (path) =>
		page.evaluate((to) => {
			history.pushState({}, "", to);
			dispatchEvent(new PopStateEvent("popstate"));
		}, path);
	const at = (path) =>
		page.waitForURL((url) => url.pathname + url.search === path);
	const projectBoard = `/projects/${projectId}?view=board`;
	const projectRows = async () =>
		(await json("/work-items"))
			.filter((item) => item.projectId === projectId)
			.map(({ key, columnId, position, version, status }) => ({
				key,
				columnId: columnId ?? null,
				position,
				version,
				status: status.name,
			}));
	const places = (rows) =>
		rows.map(({ key, columnId, position }) => ({ key, columnId, position }));

	/** Drags a card by its title into a column; both must be on screen. */
	async function dragCard(cardId, title, from, to) {
		// Another test file's event refreshes the board, which would reset a
		// card in mid-air. Hold the browser's board reads until the drop saved.
		let release;
		const held = new Promise((resolve) => {
			release = resolve;
		});
		const boardRoute = "**/api/workspaces/*/board";
		await page.route(boardRoute, async (route) => {
			await held;
			await route.continue();
		});
		// Let a read that started before the hold land first.
		await page.waitForTimeout(500);
		try {
			const handle = inColumn(from, title);
			await handle.hover();
			const start = await handle.boundingBox();
			const target = await region(to).boundingBox();
			assert.ok(start && target, `${from} and ${to} should be on screen`);
			const y = start.y + start.height / 2;
			await page.mouse.move(start.x + 10, y);
			await page.mouse.down();
			await page.mouse.move(start.x + 24, y, { steps: 3 });
			await page.mouse.move(target.x + target.width / 2, y, { steps: 10 });
			await inColumn(to, title).waitFor();
			const moved = page.waitForResponse(
				(res) =>
					res.request().method() === "POST" &&
					new URL(res.url()).pathname.endsWith(`/cards/${cardId}/move`),
			);
			await page.mouse.up();
			assert.equal((await moved).status(), 200, "saving the move succeeds");
		} finally {
			release();
			await page.unrouteAll({ behavior: "wait" });
		}
		await inColumn(to, title).waitFor();
	}

	assert.ok(process.env.DATABASE_URL, "this test needs DATABASE_URL");
	const [cardId] = cardIds;
	let unplacedKey;
	let log;
	try {
		unplacedKey = await createUnplaced({ title: UNPLACED_TITLE, projectId });
		// Its event also makes the open board forget the task above.
		await createCard({ columnId, title: SECOND_TITLE, projectId });

		const { columns } = await json("/board");
		const titles = columns.map((column) => column.title);
		const fromIndex = columns.findIndex((column) => column.id === columnId);
		const from = titles[fromIndex];
		const to = titles[fromIndex + 1];
		const toId = columns[fromIndex + 1].id;
		const before = await projectRows();
		const cardKey = (await json("/work-items")).find(
			(item) => item.title === LABELED_TITLE,
		).key;
		const row = (rows) => rows.find(({ key }) => key === cardKey);
		log = logTaskWrites();
		const { writes } = log;

		// Old and new links, and the view switch.
		await goInApp(`/tracker/p/${projectId}?view=board`);
		await at(projectBoard);
		await pressed("Board");
		await goInApp(`/projects/${projectId}?view=list`);
		await pressed("Planning");
		await viewButton("Board").click();
		await at(projectBoard);

		// The workspace's columns in order, only this project's cards.
		await inColumn("Unplaced", UNPLACED_TITLE).waitFor();
		await inColumn(from, LABELED_TITLE).waitFor();
		await inColumn(from, SECOND_TITLE).waitFor();
		await hidden(DUE_TITLE);
		assert.deepEqual(await page.locator("main section h2").allTextContents(), [
			"Unplaced",
			...titles,
		]);
		// The Board, not the box around the view switch, takes the free height.
		const viewSwitch = await viewButton("Board").boundingBox();
		const boardTools = await filterTrigger().boundingBox();
		const gap = boardTools.y - (viewSwitch.y + viewSwitch.height);
		assert.ok(
			gap >= 0 && gap < 64,
			`the Board should start right below the view switch, not ${gap}px under it`,
		);
		assert.equal(
			await region("Unplaced")
				.locator('[aria-roledescription="sortable"]')
				.count(),
			0,
			"an unplaced task should not be draggable",
		);

		// Filtering and switching views place nothing and save nothing.
		await (await labelChip()).click();
		await hidden(SECOND_TITLE);
		await hidden(UNPLACED_TITLE);
		await inColumn(from, LABELED_TITLE).waitFor();
		await page.keyboard.press("Escape");
		await labelBadge().click();
		await inColumn("Unplaced", UNPLACED_TITLE).waitFor();
		for (const [view, content] of [
			[
				"Timeline",
				page.getByRole("group", { name: "Calendar navigation", exact: true }),
			],
			["List", page.getByTestId(`tracker-row-${cardKey}`)],
			["Board", inColumn(from, LABELED_TITLE)],
		]) {
			const tab = view === "List" ? "Planning" : view;
			await viewButton(tab).click();
			await pressed(tab);
			if (view === "List")
				await page
					.getByRole("combobox", { name: "Group by", exact: true })
					.selectOption("phase");
			await content.waitFor();
		}
		await inColumn("Unplaced", UNPLACED_TITLE).waitFor();
		assert.deepEqual(writes, [], "looking around should save nothing");
		assert.deepEqual(await projectRows(), before);

		// Tasks open by key, and Back returns to the project Board.
		await inColumn(from, LABELED_TITLE).click();
		await region(from)
			.getByRole("button", {
				name: `Open details for ${LABELED_TITLE}`,
				exact: true,
			})
			.click();
		await at(`${projectBoard}&task=${cardKey}`);
		await page.goBack();
		await at(projectBoard);
		await pressed("Board");
		await inColumn("Unplaced", UNPLACED_TITLE).click();
		await at(`${projectBoard}&task=${unplacedKey}`);
		await page.goBack();
		await at(projectBoard);

		// A move on the project Board shows everywhere, with one key.
		await inColumn(from, LABELED_TITLE).waitFor();
		await dragCard(cardId, LABELED_TITLE, from, to);
		assert.deepEqual(
			writes,
			[`POST /api/workspaces/${workspaceId}/cards/${cardId}/move`],
			"the move is the only write",
		);
		await region(to).getByText(cardKey, { exact: true }).waitFor();
		const moved = row(await projectRows());
		assert.equal(moved.columnId, toId, "the move is saved under the same key");
		assert.notEqual(moved.status, row(before).status);
		await viewButton("Planning").click();
		await page
			.getByRole("combobox", { name: "Group by", exact: true })
			.selectOption("phase");
		await page
			.getByRole("button", {
				name: `Status for ${cardKey}: ${moved.status}`,
				exact: true,
			})
			.waitFor();

		// The workspace Board has it there too, and a move back shows here.
		await gotoBoard();
		await (await labelChip()).click();
		await page.keyboard.press("Escape");
		await inColumn(to, LABELED_TITLE).waitFor();
		await region(to).getByText(cardKey, { exact: true }).waitFor();
		await dragCard(cardId, LABELED_TITLE, to, from);
		await goInApp(projectBoard);
		await inColumn(from, LABELED_TITLE).waitFor();
		const returned = await projectRows();
		assert.equal(row(returned).columnId, columnId);
		assert.equal(row(returned).status, row(before).status);

		// Planning places nothing: turn sprints on, date the unplaced task.
		const project = (await json("/tracker/projects")).find(
			({ id }) => id === projectId,
		);
		const headers = await csrfHeaders();
		const settings = await page.request.patch(
			wsApi(`/tracker/projects/${projectId}/settings`),
			{ headers, data: { version: project.version, sprintsEnabled: true } },
		);
		assert.equal(settings.status(), 200, "turning sprints on should succeed");
		const dated = await page.request.patch(
			wsApi(`/work-items/${unplacedKey}`),
			{ headers, data: { version: 1, endDate: todayIn(timezone) } },
		);
		assert.equal(dated.status(), 200, "dating the task should succeed");
		await (await filters())
			.getByRole("button", { name: "Due this week" })
			.click();
		await hidden(LABELED_TITLE);
		await inColumn("Unplaced", UNPLACED_TITLE).waitFor();
		assert.deepEqual(places(await projectRows()), places(returned));
	} finally {
		log?.stop();
		if (unplacedKey) await deleteTask(unplacedKey);
		// Leave Tasks as the next test expects it: Board view, no filter.
		await page.keyboard.press("Escape");
		await gotoBoard();
		const clear = page.getByRole("button", { name: "Clear all", exact: true });
		if (await clear.isVisible()) await clear.click();
	}
});

// #444: each List group's toggle keeps the group name as its accessible name
// and carries its task count as the accessible description. Client-side
// navigation only, like the tests above.
test("List group toggles describe their task count (#444)", async () => {
	await gotoBoard();
	await page.getByRole("tab", { name: "List", exact: true }).click();
	const toggles = page
		.getByTestId("list-view")
		.locator("h2 > button[aria-expanded]");
	await toggles.first().waitFor();
	const described = await toggles.evaluateAll((buttons) =>
		buttons.map((button) => {
			const ids = (button.getAttribute("aria-describedby") ?? "").split(" ");
			return ids
				.map((id) => document.getElementById(id)?.textContent ?? "")
				.join(" ")
				.trim();
		}),
	);
	assert.ok(described.length > 0, "List shows at least one group");
	for (const text of described) assert.match(text, /^\d+ tasks?$/);
	await page.getByRole("tab", { name: "Board", exact: true }).click();
});

// #362 wave 5: the global search (Cmd K) field and the Focus page task search
// use the shared field. Client-side navigation only, like the earlier #362
// tests. The Focus page needs focus mode on (set in the CI screenshots job).
test("Global search and Focus task search share shapes in every theme (#362)", async () => {
	for (const expected of THEMES) {
		const label = `${expected.theme}/${expected.mode}`;
		await pickTheme(expected);

		await page
			.getByRole("button", {
				name: "Search tasks, projects and pages",
				exact: true,
			})
			.first()
			.click();
		const combo = page.getByRole("combobox", {
			name: "Search tasks, projects and pages",
			exact: true,
		});
		await combo.waitFor();
		const field = await shape(combo);
		assert.equal(
			field.radius,
			expected.field,
			`${label}: global search radius`,
		);
		assert.equal(field.height, 40, `${label}: global search height`);
		await combo.press("Escape");
		await combo.waitFor({ state: "detached" });

		if (process.env.FOCUS_MODE_ENABLED !== "true") continue;
		await mainNav()
			.getByRole("link", { name: /^Focus\b/ })
			.click();
		const search = page.getByRole("searchbox", { name: "Search tasks" });
		await search.waitFor();
		const s = await shape(search);
		assert.equal(s.radius, expected.toolbar, `${label}: Focus search radius`);
		assert.equal(s.height, 36, `${label}: Focus search height`);
		// The Focus page hides the app chrome; history back is client-side.
		await page.goBack();
		await page.getByRole("button", { name: /^Filters/ }).waitFor();
	}
});

// #362 wave 5b: the sign-in fields use the default shared field in Pastel
// light (the login page has no theme switch), with the show password button
// inside the password field. Read in before(), so no extra login.
test("sign-in fields use the default shared field (#362)", () => {
	assert.ok(signInFields, "the login form should have rendered its fields");
	const pastel = THEMES[0];
	for (const name of ["username", "password"]) {
		assert.equal(
			signInFields[name].radius,
			pastel.field,
			`sign-in ${name} radius`,
		);
		assert.equal(signInFields[name].height, 40, `sign-in ${name} height`);
	}
	const field = signInFields.passwordBox;
	const toggle = signInFields.toggleBox;
	const inside =
		toggle.left >= field.left - 0.5 &&
		toggle.right <= field.right + 0.5 &&
		toggle.top >= field.top - 0.5 &&
		toggle.bottom <= field.bottom + 0.5;
	assert.ok(inside, "the show password button sits inside the field");
});

// #362: on touch screens shared fields use the base text size (16px in
// Pastel) so iOS Safari doesn't zoom on focus. Touch emulation runs on the
// same page through CDP, so no new context and no extra login.
test("shared fields use 16px text on touch screens (#362)", async () => {
	// Earlier tests end in Apple dark, where the base text size is 17px.
	await pickTheme({ theme: "pastel", mode: "light" });
	const cdp = await context.newCDPSession(page);
	try {
		await cdp.send("Emulation.setTouchEmulationEnabled", {
			enabled: true,
			maxTouchPoints: 1,
		});
		assert.equal(
			await page.evaluate(() => matchMedia("(any-pointer: coarse)").matches),
			true,
			"touch emulation should make (any-pointer: coarse) match",
		);
		const fontSize = (locator) =>
			locator.evaluate((el) => getComputedStyle(el).fontSize);

		await openSettings();
		const dialog = settingsDialog();
		await dialog.getByRole("button", { name: "Profile", exact: true }).click();
		assert.equal(
			await fontSize(dialog.getByRole("textbox", { name: "Display name" })),
			"16px",
			"Display name text on touch",
		);
		await closeSettings();

		await gotoBoard();
		await page.getByRole("tab", { name: "List", exact: true }).click();
		await page.getByRole("combobox", { name: "Group by" }).waitFor();

		await page.getByRole("tab", { name: "Board", exact: true }).click();
		const panel = await openCardPanel(LABELED_TITLE);
		assert.equal(
			await fontSize(
				panel.getByRole("textbox", { name: "Title", exact: true }),
			),
			"16px",
			"card Title text on touch",
		);
		assert.equal(
			await fontSize(panel.getByPlaceholder("Search members…")),
			"16px",
			"assignee search text on touch",
		);
		await panel.getByRole("button", { name: "Close panel" }).click();
		await panel.waitFor({ state: "detached" });
	} finally {
		await cdp
			.send("Emulation.setTouchEmulationEnabled", { enabled: false })
			.catch(() => undefined);
		await cdp.detach().catch(() => undefined);
	}
});

// #425 and #426: the Board's New task feedback. Both cases are client-side,
// so the network is faked with page.route instead of changing the shared demo
// workspace's Backlog, which other e2e files use at the same time. Kept in
// this file so it reuses its login (the e2e run is near the CI login budget).
test("New task stays pending while the board loads, with no missing Backlog notice (#425)", async () => {
	let release;
	const held = new Promise((resolve) => {
		release = resolve;
	});
	const boardRoute = "**/api/workspaces/*/board";
	await page.route(boardRoute, async (route) => {
		if (route.request().method() === "GET") await held;
		await route.fallback();
	});
	try {
		await page.goto(`${BASE_URL}/board`);
		const newTask = page.getByRole("button", { name: "New task", exact: true });
		await newTask.waitFor();
		// This is also the run's fresh load of the old /board link (#479).
		await tasksHeading().waitFor();
		assert.equal(await newTask.isDisabled(), true, "New task while loading");
		assert.equal(await newTask.getAttribute("aria-busy"), "true");
		assert.equal(
			await page.getByText("No Backlog column is configured").count(),
			0,
			"no missing Backlog notice while the board loads",
		);
		release();
		await shown(LABELED_TITLE);
		assert.equal(await newTask.isEnabled(), true, "New task once loaded");
		assert.equal(await newTask.getAttribute("aria-busy"), null);
	} finally {
		release();
		await page.unroute(boardRoute);
	}
});

test("a stale New task that hits the missing Backlog 409 says so, not WIP (#426)", async () => {
	const cardsRoute = "**/api/workspaces/*/cards";
	await page.route(cardsRoute, (route) =>
		route.request().method() === "POST"
			? route.fulfill({
					status: 409,
					contentType: "application/json",
					body: JSON.stringify({ error: "No Backlog column is configured" }),
				})
			: route.fallback(),
	);
	try {
		await page.getByRole("button", { name: "New task", exact: true }).click();
		const editor = page.getByRole("combobox", {
			name: "Task title",
			exact: true,
		});
		await editor.waitFor();
		await editor.fill(`E2E stale backlog ${STAMP}`);
		await page
			.getByRole("button", { name: "Add to board", exact: true })
			.click();
		await page
			.getByRole("status")
			.filter({ hasText: "No Backlog column is configured" })
			.waitFor();
		assert.equal(await page.getByText("WIP limit reached").count(), 0);
		await page.getByRole("button", { name: "Cancel", exact: true }).click();
		await editor.waitFor({ state: "detached" });
	} finally {
		await page.unroute(cardsRoute);
	}
});

// #440: a 409 on create runs the board refresh that submit cancelled, so the
// open composer shows the current Backlog. Faked like #426; the refreshed
// board is served with no Backlog role. Kept near the end of the file because
// the page's board state stays fake until its next real refresh.
test("a 409 on New task refreshes the board, so the composer drops Creates in Backlog (#440)", async () => {
	let stale = false;
	const cardsRoute = "**/api/workspaces/*/cards";
	const boardRoute = "**/api/workspaces/*/board";
	await page.route(cardsRoute, (route) => {
		if (route.request().method() !== "POST") return route.fallback();
		stale = true;
		return route.fulfill({
			status: 409,
			contentType: "application/json",
			body: JSON.stringify({ error: "No Backlog column is configured" }),
		});
	});
	await page.route(boardRoute, async (route) => {
		if (!stale || route.request().method() !== "GET") return route.fallback();
		const response = await route.fetch();
		const board = await response.json();
		for (const c of board.columns) c.statusRole = null;
		await route.fulfill({ response, json: board });
	});
	try {
		await page.getByRole("button", { name: "New task", exact: true }).click();
		const editor = page.getByRole("combobox", {
			name: "Task title",
			exact: true,
		});
		await editor.waitFor();
		await page.getByText("Creates in Backlog", { exact: true }).waitFor();
		await editor.fill(`E2E refresh after 409 ${STAMP}`);
		await page
			.getByRole("button", { name: "Add to board", exact: true })
			.click();
		// The composer's line is a <p>; the toast with the same words is not.
		await page
			.locator("p", { hasText: /^No Backlog column is configured$/ })
			.waitFor();
		assert.equal(
			await page.getByText("Creates in Backlog", { exact: true }).count(),
			0,
			"the composer should no longer promise Backlog",
		);
	} finally {
		// Wait for a board fetch still in its handler, so it can't fulfill
		// after the unroute and fail a later test.
		await page.unrouteAll({ behavior: "wait" });
	}
	await page.keyboard.press("Escape");
	const cancel = page.getByRole("button", { name: "Cancel", exact: true });
	if (await cancel.count()) await cancel.click();
});

// #429: after Create another, My Work re-reads Backlog capacity. The task is
// real; once it exists, every board read pins the Backlog WIP limit to its
// card count (the shared demo Backlog itself is left alone).
test("My Work Create another re-reads Backlog capacity (#429)", async () => {
	let full = false;
	const boardRoute = "**/api/workspaces/*/board";
	await page.route(boardRoute, async (route) => {
		if (!full || route.request().method() !== "GET") return route.fallback();
		const response = await route.fetch();
		const board = await response.json();
		const backlog = board.columns
			.filter((c) => !c.isDone && c.statusRole === "backlog")
			.sort((a, b) => a.position - b.position || a.id - b.id)[0];
		if (backlog) backlog.wipLimit = backlog.cards.length;
		await route.fulfill({ response, json: board });
	});
	try {
		await gotoMyWork();
		await page.getByRole("button", { name: "New task", exact: true }).click();
		const dialog = page.getByRole("dialog", { name: "New task" });
		await dialog.getByText("Backlog", { exact: true }).waitFor();
		const title = dialog.getByRole("combobox", { name: /task title/i });
		await title.fill(`E2E create another ${STAMP}`);
		const created = page.waitForResponse(
			(res) =>
				/\/api\/workspaces\/\d+\/cards$/.test(new URL(res.url()).pathname) &&
				res.request().method() === "POST",
		);
		await dialog.getByRole("button", { name: "Create task" }).click();
		const res = await created;
		assert.equal(res.status(), 201, "the first task should be created");
		cardIds.push((await res.json()).id);
		full = true;
		await dialog.getByRole("button", { name: "Create another" }).click();
		await title.fill(`E2E one too many ${STAMP}`);
		await dialog.getByText("Backlog has reached its WIP limit").waitFor();
		assert.equal(
			await dialog.getByRole("button", { name: "Create task" }).isDisabled(),
			true,
			"a full Backlog should block the next task",
		);
	} finally {
		await page.unrouteAll({ behavior: "wait" });
	}
	await page.getByRole("button", { name: "Close dialog" }).click();
});

// #421: creating a task in a full Backlog still names the invalid fields.
// API-only, in a throwaway workspace, so it reuses this file's sign-in.
test("a full Backlog still reports invalid task fields (#421)", async () => {
	const created = await page.request.post(`${BASE_URL}/api/workspaces`, {
		headers: await csrfHeaders(),
		data: { name: `E2E full Backlog ${STAMP}` },
	});
	assert.equal(created.status(), 201, "creating the workspace should work");
	const { id } = await created.json();
	const api = (path) => `${BASE_URL}/api/workspaces/${id}${path}`;
	try {
		const column = await page.request.post(api("/columns"), {
			headers: await csrfHeaders(),
			data: { title: "Inbox", statusRole: "backlog" },
		});
		assert.equal(column.status(), 201, "creating the Backlog should work");
		const columnId = (await column.json()).id;
		const limited = await page.request.patch(api(`/columns/${columnId}`), {
			headers: await csrfHeaders(),
			data: { wipLimit: 1 },
		});
		assert.equal(limited.status(), 200, "setting the WIP limit should work");

		const post = async (data) =>
			page.request.post(api("/cards"), {
				headers: await csrfHeaders(),
				data,
			});
		assert.equal((await post({ title: "fills the Backlog" })).status(), 201);

		const invalid = await post({ title: "bad priority", priorityId: "high" });
		assert.equal(invalid.status(), 400, "invalid fields come before WIP");
		const body = await invalid.json();
		assert.match(body.fieldErrors?.priorityId ?? "", /integer/);

		const full = await post({ title: "over the limit" });
		assert.equal(full.status(), 409);
		assert.equal((await full.json()).error, "WIP limit reached for Backlog");
	} finally {
		await page.request
			.delete(`${BASE_URL}/api/workspaces/${id}`, {
				headers: await csrfHeaders(),
			})
			.catch(() => undefined);
	}
});
