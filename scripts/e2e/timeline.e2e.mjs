// End-to-end check of the #266 project timeline: a signed-in person gives a
// card a start date from its detail, sees it as a multi-day bar on the
// project's timeline, drags the bar two days later and sees the new dates
// stay after a reload. Also checks #407: a planning setting switched on for one
// of two differently configured projects survives a page load, and the other
// project and both tasks stay as they were. And #406: linked tasks get a
// connector that never blocks the bars it crosses, a loop is refused, and a
// date moved into conflict is marked without moving any other task.
//
// The settings tests run around the phase test on purpose. Page loads and
// sign-ins share a tight /api/auth budget in CI (see workspace-a11y.e2e.mjs),
// so they use that test's page load instead of adding one.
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
const CARD_TITLE = `E2E timeline card ${stamp}`;
const PROJECT_NAME = `E2E timeline ${stamp}`;
const OTHER_PROJECT_NAME = `E2E settings ${stamp}`;

// Dates are the browser's own today and later; the timeline opens on this
// week's Monday for 14 days, so today through today + 4 is always in view.
const pad = (n) => String(n).padStart(2, "0");
const now = new Date();
const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const DAY_MS = 86_400_000;
const addDays = (iso, n) =>
	new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS)
		.toISOString()
		.slice(0, 10);
const MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
];
const short = (iso) => {
	const [, m, d] = iso.split("-").map(Number);
	return `${MONTHS[m - 1]} ${d}`;
};

const START = today;
const DUE = addDays(today, 2);

let browser;
let context;
let page;
let workspaceId;
let cardId;
let cardKey;
let projectId;
// The second, differently configured project of the settings tests.
let otherCard;
let otherProjectId;
// The linked cards of the #406 tests.
const linkCards = [];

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

// The card's save goes to its board PATCH, not the tracker one.
const isCardSave = (res) =>
	res.request().method() === "PATCH" &&
	new URL(res.url()).pathname.endsWith(`/cards/${cardId}`);

// The bar's name reads "KEY Title: Dec 8 to Dec 10, N% done".
const barName = (start, due) =>
	new RegExp(`^${cardKey} ${CARD_TITLE}: ${short(start)} to ${short(due)},`);

/** Moves to a project inside the app, without a page load. */
async function showProject(id, name) {
	await page.evaluate((to) => {
		history.pushState({}, "", to);
		dispatchEvent(new PopStateEvent("popstate"));
	}, `/projects/${id}`);
	await page.getByRole("heading", { level: 1, name, exact: true }).waitFor();
}

async function openProjectSettings() {
	await page.getByRole("button", { name: "Project settings" }).click();
	const dialog = page.getByRole("dialog", { name: "Project settings" });
	await dialog.waitFor();
	return dialog;
}

// The boxes follow the saved project, so wait for a state instead of reading
// it once.
async function expectSettings(dialog, { sprints, estimates }) {
	for (const [name, checked] of [
		["Sprint planning", sprints],
		["Time estimates", estimates],
	]) {
		await dialog.getByRole("checkbox", { name, checked }).waitFor();
	}
}

async function closeSettings(dialog) {
	// Escape is ignored while a save finishes.
	await page.waitForFunction(
		(el) => el?.getAttribute("aria-busy") === "false",
		await dialog.elementHandle(),
	);
	await page.keyboard.press("Escape");
	await dialog.waitFor({ state: "detached" });
	await page.waitForFunction(
		() =>
			document.activeElement?.getAttribute("aria-label") === "Project settings",
	);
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
	const columnId = (await board.json()).columns.find((c) => !c.isDone)?.id;
	assert.ok(Number.isInteger(columnId), "the board should have an open column");

	const project = await page.request.post(wsApi("/tracker/projects"), {
		headers: await csrfHeaders(),
		data: { name: PROJECT_NAME },
	});
	assert.equal(project.status(), 201, "creating the project should succeed");
	projectId = (await project.json()).id;

	const card = await page.request.post(wsApi("/cards"), {
		headers: await csrfHeaders(),
		data: { columnId, title: CARD_TITLE, projectId, dueDate: DUE },
	});
	assert.equal(card.status(), 201, "creating the test card should succeed");
	const created = await card.json();
	cardId = created.id;
	cardKey = created.key;
	assert.equal(created.startDate ?? null, null, "the card starts undated");
});

after(async () => {
	for (const { id } of linkCards) {
		await page.request
			.delete(wsApi(`/cards/${id}`), { headers: await csrfHeaders() })
			.catch(ignore);
	}
	if (otherCard) {
		await page.request
			.delete(wsApi(`/cards/${otherCard.id}`), {
				headers: await csrfHeaders(),
			})
			.catch(ignore);
	}
	if (otherProjectId) {
		await page.request
			.delete(wsApi(`/tracker/projects/${otherProjectId}`), {
				headers: await csrfHeaders(),
			})
			.catch(ignore);
	}
	if (cardId) {
		await page.request
			.delete(wsApi(`/cards/${cardId}`), {
				headers: await csrfHeaders(),
			})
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

test("a start date makes a multi-day bar that can be dragged to new dates", async () => {
	// Set the start date from the card's detail.
	await page.goto(`${BASE_URL}/tracker/${cardKey}`);
	await page.getByLabel("Start date").fill(START);
	const saved = page.waitForResponse(isCardSave);
	await page.getByRole("button", { name: "Save", exact: true }).click();
	assert.equal((await saved).status(), 200, "saving the start date succeeds");

	// The project's timeline shows the card as a bar from start to due.
	await page.goto(`${BASE_URL}/projects/${projectId}?view=timeline`);
	const bar = page.getByRole("button", { name: barName(START, DUE) });
	await bar.waitFor();

	// Drag the bar two day columns to the right.
	const column = await page.getByTestId("gantt-column").first().boundingBox();
	const box = await bar.boundingBox();
	assert.ok(column && box, "the timeline and bar should be on screen");
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;
	const moved = page.waitForResponse(isCardSave);
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + column.width * 2, y, { steps: 10 });
	await page.mouse.up();
	assert.equal((await moved).status(), 200, "saving the drag succeeds");

	const newStart = addDays(START, 2);
	const newDue = addDays(DUE, 2);
	await page.getByRole("button", { name: barName(newStart, newDue) }).waitFor();
	assert.equal(
		new URL(page.url()).pathname,
		`/projects/${projectId}`,
		"dropping the bar does not open the card",
	);

	// The new dates are saved.
	await page.reload();
	await page.getByRole("button", { name: barName(newStart, newDue) }).waitFor();
	const item = await page.request.get(wsApi(`/tracker/items/${cardKey}`));
	assert.equal(item.status(), 200);
	const dates = await item.json();
	assert.equal(dates.startDate, newStart, "the new start date is saved");
	assert.equal(dates.dueDate, newDue, "the new due date is saved");
});

test("sprint planning can be turned on for one of two projects", async () => {
	const headers = await csrfHeaders();
	const other = await page.request.post(wsApi("/tracker/projects"), {
		headers,
		data: { name: OTHER_PROJECT_NAME },
	});
	assert.equal(other.status(), 201, "creating the other project succeeds");
	const { id, version } = await other.json();
	otherProjectId = id;
	const configured = await page.request.patch(
		wsApi(`/tracker/projects/${otherProjectId}/settings`),
		{ headers, data: { version, timeEstimatesEnabled: true } },
	);
	assert.equal(configured.status(), 200, "configuring it succeeds");
	const board = await (await page.request.get(wsApi("/board"))).json();
	const card = await page.request.post(wsApi("/cards"), {
		headers,
		data: {
			columnId: board.columns.find((c) => !c.isDone).id,
			title: `E2E settings card ${stamp}`,
			projectId: otherProjectId,
		},
	});
	assert.equal(card.status(), 201, "creating its card succeeds");
	otherCard = await card.json();

	await showProject(projectId, PROJECT_NAME);
	// Gone after a real page load; the last test checks that.
	await page.evaluate(() => {
		window.e2eBeforePageLoad = true;
	});
	const dialog = await openProjectSettings();
	await expectSettings(dialog, { sprints: false, estimates: false });
	await dialog
		.getByRole("button", { name: new RegExp(`^Remove .*@${USERNAME}\\)$`) })
		.waitFor();

	const saved = page.waitForResponse(
		(res) =>
			res.request().method() === "PATCH" &&
			new URL(res.url()).pathname.endsWith(
				`/tracker/projects/${projectId}/settings`,
			),
	);
	await dialog.getByRole("checkbox", { name: "Sprint planning" }).click();
	assert.equal((await saved).status(), 200, "saving the setting succeeds");
	await expectSettings(dialog, { sprints: true, estimates: false });
	await closeSettings(dialog);
});

test("saving a one-day phase outside the calendar range brings it into view", async () => {
	await page.goto(`${BASE_URL}/projects/${projectId}?view=timeline`);
	const date = addDays(today, 35);
	const name = `Release review ${stamp}`;
	const path = `/api/workspaces/${workspaceId}/tracker/projects/${projectId}/phases`;

	await page.getByRole("button", { name: "Timeline options" }).click();
	await page.getByRole("button", { name: "Add phase" }).click();
	const form = page.getByRole("form", { name: "Add phase" });
	assert.equal(
		await form
			.getByLabel("Name")
			.evaluate((field) => field === document.activeElement),
		true,
	);
	await form.getByLabel("Name").fill(name);
	await form.getByLabel("Start date").fill(date);
	await form.getByLabel("End date").fill(date);
	const saved = page.waitForResponse(
		(response) =>
			response.request().method() === "POST" &&
			new URL(response.url()).pathname === path,
	);
	await form.getByRole("button", { name: "Add", exact: true }).click();
	const result = await saved;
	assert.equal(result.status(), 201);

	const markers = page.getByRole("list", { name: "Phases" });
	await markers.getByText(name, { exact: true }).waitFor();
});

async function addLinkCard(name, startDate, dueDate) {
	const headers = await csrfHeaders();
	const board = await (await page.request.get(wsApi("/board"))).json();
	const created = await page.request.post(wsApi("/cards"), {
		headers,
		data: {
			columnId: board.columns.find((c) => !c.isDone).id,
			title: `E2E ${name} ${stamp}`,
			projectId,
			dueDate,
		},
	});
	assert.equal(created.status(), 201, `creating ${name} succeeds`);
	const card = await created.json();
	linkCards.push(card);
	const dated = await page.request.patch(wsApi(`/cards/${card.id}`), {
		headers,
		data: { version: card.version, startDate },
	});
	assert.equal(dated.status(), 200, `dating ${name} succeeds`);
	return card;
}

/** The dates the server holds for a card. */
async function savedDates({ key }) {
	const res = await page.request.get(wsApi(`/tracker/items/${key}`));
	assert.equal(res.status(), 200);
	const { startDate, dueDate } = await res.json();
	return [startDate, dueDate];
}

const linkBar = ({ key }) =>
	page.getByRole("button", { name: new RegExp(`^${key} .*: `) });
/** The same bar, once it shows these dates. */
const datedBar = ({ key }, start, due) =>
	page.getByRole("button", {
		name: new RegExp(`^${key} .*: ${short(start)} to ${short(due)},`),
	});

/** Drags from a point by whole days and waits for the card's save. */
async function dragDays(card, point, dayCount) {
	const column = await page.getByTestId("gantt-column").first().boundingBox();
	const saved = page.waitForResponse(
		(res) =>
			res.request().method() === "PATCH" &&
			new URL(res.url()).pathname.endsWith(`/cards/${card.id}`),
	);
	await page.mouse.move(point.x, point.y);
	await page.mouse.down();
	await page.mouse.move(point.x + column.width * dayCount, point.y, {
		steps: 10,
	});
	// People stop before they let go. The bar has followed the pointer by then,
	// which must not count against the drag (#653).
	await page.waitForTimeout(100);
	await page.mouse.up();
	assert.equal((await saved).status(), 200, "saving the drag succeeds");
}

test("connectors cross bars without blocking them and follow link changes", async () => {
	const first = await addLinkCard("first", today, today);
	const middle = await addLinkCard("middle", today, addDays(today, 3));
	const last = await addLinkCard("last", addDays(today, 2), addDays(today, 3));
	const links = wsApi(`/tracker/projects/${projectId}/dependencies`);
	const added = await page.request.post(links, {
		headers: await csrfHeaders(),
		data: { predecessorId: first.id, successorId: last.id },
	});
	assert.equal(added.status(), 201, "linking the tasks succeeds");

	// The previous test left this page on a later month.
	await page.evaluate(() => {
		window.e2eLinksPage = true;
	});
	await page.getByRole("button", { name: "Today", exact: true }).click();
	const connector = page.getByTestId("gantt-connector");
	await connector.waitFor({ state: "attached" });
	assert.equal(await connector.count(), 1);

	/**
	 * A point on the curve that lies inside the middle task's bar. Both are read
	 * at once, and again until they meet: a live update can still move them
	 * (#546).
	 */
	const crossing = async (start, due) => {
		await datedBar(middle, start, due).scrollIntoViewIfNeeded();
		const found = await page.waitForFunction((key) => {
			const path = document.querySelector(
				'[data-testid="gantt-connector"] path',
			);
			const bar = document
				.querySelector(`[data-gantt-feature="${key}"]`)
				?.getBoundingClientRect();
			if (!path || !bar) return null;
			const toScreen = path.getScreenCTM();
			const length = path.getTotalLength();
			for (let i = 0; i <= 200; i++) {
				const { x, y } = path
					.getPointAtLength((length * i) / 200)
					.matrixTransform(toScreen);
				const inside =
					x > bar.x + 15 &&
					x < bar.x + bar.width - 15 &&
					y > bar.y + 5 &&
					y < bar.y + bar.height - 5;
				if (inside) return { x, y };
			}
			return null;
		}, middle.key);
		return found.jsonValue();
	};
	const middleOf = async (bar) => {
		const { x, y, width, height } = await bar.boundingBox();
		return { x: x + width / 2, y: y + height / 2 };
	};

	// Drag, then resize at the edge where the connector starts, then click.
	await dragDays(middle, await crossing(today, addDays(today, 3)), 1);
	assert.deepEqual(await savedDates(middle), [
		addDays(today, 1),
		addDays(today, 4),
	]);
	const later = datedBar(middle, addDays(today, 1), addDays(today, 4));
	await dragDays(middle, await middleOf(later), -1);
	await datedBar(middle, today, addDays(today, 3)).waitFor();
	const edge = await datedBar(first, today, today).boundingBox();
	await dragDays(
		first,
		{ x: edge.x + edge.width - 3, y: edge.y + edge.height / 2 },
		1,
	);
	assert.deepEqual(await savedDates(first), [today, addDays(today, 1)]);
	assert.deepEqual(
		await savedDates(last),
		[addDays(today, 2), addDays(today, 3)],
		"the linked task keeps its dates",
	);

	const removed = await page.request.delete(`${links}/${first.id}/${last.id}`, {
		headers: await csrfHeaders(),
	});
	assert.equal(removed.status(), 204, "removing the link succeeds");
	await connector.waitFor({ state: "detached" });

	const relinked = await page.request.post(links, {
		headers: await csrfHeaders(),
		data: { predecessorId: first.id, successorId: last.id },
	});
	assert.equal(relinked.status(), 201);
	await connector.waitFor({ state: "attached" });
	assert.equal(
		await page.evaluate(() => window.e2eLinksPage),
		true,
		"the connector changed without a page load",
	);

	const { x, y } = await crossing(today, addDays(today, 3));
	await page.mouse.click(x, y);
	await page.waitForURL(
		(url) =>
			url.pathname === `/projects/${projectId}` &&
			url.searchParams.get("task") === middle.key,
	);
});

/** Moves inside the app, without a page load. */
const goInApp = (to) =>
	page.evaluate((path) => {
		history.pushState({}, "", path);
		dispatchEvent(new PopStateEvent("popstate"));
	}, to);

/** Picks a task in one of the current task page's link groups. */
async function pickLink(addLabel, card, status) {
	const answered = page.waitForResponse(
		(res) =>
			res.request().method() === "POST" &&
			new URL(res.url()).pathname.endsWith("/dependencies"),
	);
	await page.getByRole("button", { name: addLabel }).click();
	await page.getByRole("option", { name: card.title }).click();
	assert.equal((await answered).status(), status);
}

test("linking A to B to C refuses C to A and shows a date conflict", async () => {
	const a = await addLinkCard("A", today, addDays(today, 1));
	const b = await addLinkCard("B", addDays(today, 2), addDays(today, 3));
	const c = await addLinkCard("C", addDays(today, 4), addDays(today, 4));
	const named = ({ key, title }) => `${key} ${title}`;
	const showTask = async (card) => {
		await goInApp(`/tracker/${card.key}`);
		await page.waitForFunction(
			(title) => document.querySelector("#tracker-title")?.value === title,
			card.title,
		);
		const summary = page
			.locator("summary")
			.filter({ hasText: /^Linked tasks \(\d+\)$/i });
		await summary.waitFor();
		if ((await summary.locator("..").getAttribute("open")) === null) {
			await summary.click();
		}
	};
	const group = (name) => page.getByRole("group", { name, exact: true });
	const row = (name, card) =>
		group(name).getByRole("button", { name: named(card), exact: true });

	// A to B and B to C, both from B's page.
	await showTask(b);
	await pickLink("Add task that blocks this one", a, 201);
	await row("Blocked by", a).waitFor();
	await pickLink("Add task this one blocks", c, 201);
	await row("Blocks", c).waitFor();

	// C to A would close the loop.
	await showTask(c);
	await pickLink("Add task this one blocks", a, 409);
	await page
		.getByRole("alert")
		.getByText(
			"This link would create a loop: the second task already leads to the first.",
			{ exact: true },
		)
		.waitFor();
	assert.equal(await group("Blocks").getByRole("listitem").count(), 0);

	// The timeline draws both links; the earlier test's link is the third.
	await goInApp(`/projects/${projectId}?view=timeline`);
	const list = page.getByRole("list", { name: "Task links" });
	const entry = (text) => list.getByText(text, { exact: true });
	const aToB = `${named(a)} finishes before ${named(b)} starts`;
	const clash = `Dates conflict: ${named(b)} starts on or before the day ${named(a)} ends`;
	const reason = `Starts on or before the day ${named(a)} ends`;
	await entry(aToB).waitFor();
	await entry(`${named(b)} finishes before ${named(c)} starts`).waitFor();
	const ours = (await list.getByRole("listitem").allTextContents()).filter(
		(text) => [a, b, c].some((card) => text.includes(card.title)),
	);
	assert.equal(ours.length, 2);
	assert.equal(await page.getByTestId("gantt-connector").count(), 3);
	const dashed = page.locator(
		'[data-testid="gantt-connector"] path[stroke-dasharray]',
	);
	const dashedBefore = await dashed.count();

	// Move A's end onto B's first day.
	const writes = [];
	const record = (request) => {
		const { pathname } = new URL(request.url());
		if (
			request.method() !== "GET" &&
			/\/(cards|work-items|tracker\/items)(\/|$)/.test(pathname)
		)
			writes.push(`${request.method()} ${pathname}`);
	};
	const dragEnd = async (dayCount) => {
		await linkBar(a).scrollIntoViewIfNeeded();
		const box = await linkBar(a).boundingBox();
		await dragDays(
			a,
			{ x: box.x + box.width - 3, y: box.y + box.height / 2 },
			dayCount,
		);
	};
	page.on("request", record);
	await dragEnd(1);
	await entry(clash).waitFor();
	const why = page.getByRole("button", { name: `${b.title} ${reason}` });
	await why.waitFor();
	assert.equal(await dashed.count(), dashedBefore + 1);
	assert.deepEqual(await savedDates(a), [today, addDays(today, 2)]);
	assert.deepEqual(
		[await savedDates(b), await savedDates(c)],
		[
			[addDays(today, 2), addDays(today, 3)],
			[addDays(today, 4), addDays(today, 4)],
		],
		"B and C keep their dates",
	);
	page.off("request", record);
	assert.deepEqual(writes, [
		`PATCH /api/workspaces/${workspaceId}/cards/${a.id}`,
	]);

	// Moving it back ends the conflict.
	await dragEnd(-1);
	await entry(aToB).waitFor();
	await why.waitFor({ state: "detached" });
	assert.equal(await dashed.count(), dashedBefore);
	assert.deepEqual(await savedDates(a), [today, addDays(today, 1)]);
});

test("project settings survive the page load and stay per project", async () => {
	assert.equal(
		await page.evaluate(() => window.e2eBeforePageLoad),
		undefined,
		"the page should have been loaded again since the setting was saved",
	);
	await showProject(projectId, PROJECT_NAME);
	let dialog = await openProjectSettings();
	await expectSettings(dialog, { sprints: true, estimates: false });
	await closeSettings(dialog);

	await showProject(otherProjectId, OTHER_PROJECT_NAME);
	dialog = await openProjectSettings();
	await expectSettings(dialog, { sprints: false, estimates: true });
	await closeSettings(dialog);

	for (const [before, project] of [
		[{ id: cardId, key: cardKey }, projectId],
		[otherCard, otherProjectId],
	]) {
		const res = await page.request.get(wsApi(`/tracker/items/${before.key}`));
		assert.equal(res.status(), 200);
		const item = await res.json();
		assert.deepEqual(
			{ id: item.id, key: item.key, projectId: item.projectId },
			{ id: before.id, key: before.key, projectId: project },
			"the task keeps its ID, key and project",
		);
	}
});
