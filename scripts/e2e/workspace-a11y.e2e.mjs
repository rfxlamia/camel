// End-to-end check of #253 (workspace accessibility): skip link, keyboard
// workspace picker, the compact rail at 900px, popovers inside a 320×350
// viewport, My Work titles at 320px and at 200% font, notification bell status and
// language, and the Dashboard WIP chart's name and weekly data table.
//
// Auth budget: every /api/auth/* request shares 100 per IP per 15 minutes,
// and the dev server's StrictMode checks the session twice per page load.
// This file logs in once and does one fresh page load; everything else moves
// inside the app (history.pushState + popstate). Keep new e2e files as lean.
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

const CARD_TITLE = `E2E a11y ${Date.now()}`;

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

/**
 * Client-side navigation: no page load, so no extra session checks. The pushed
 * state has no router idx, which only matters if a route ever uses useBlocker.
 */
async function navigate(path, expectedPath = path) {
	await page.evaluate((to) => {
		history.pushState({}, "", to);
		dispatchEvent(new PopStateEvent("popstate"));
	}, path);
	await page.waitForURL(
		(url) => `${url.pathname}${url.search}` === expectedPath,
	);
}

/** Waits until the element is fully inside the viewport (1px tolerance). */
async function expectInViewport(locator, what) {
	const handle = await locator.elementHandle();
	assert.ok(handle, `${what} should exist`);
	try {
		await page.waitForFunction(
			(el) => {
				const r = el.getBoundingClientRect();
				return (
					r.width > 0 &&
					r.top >= -1 &&
					r.left >= -1 &&
					r.bottom <= innerHeight + 1 &&
					r.right <= innerWidth + 1
				);
			},
			handle,
			{ timeout: 5_000 },
		);
	} catch {
		const rect = await handle.evaluate((el) => {
			const r = el.getBoundingClientRect();
			return { top: r.top, left: r.left, bottom: r.bottom, right: r.right };
		});
		const size = page.viewportSize();
		assert.fail(
			`${what} should be inside ${size.width}×${size.height}: ${JSON.stringify(rect)}`,
		);
	}
}

const activeElement = () =>
	page.evaluate(() => {
		const el = document.activeElement;
		return {
			tag: el?.tagName,
			id: el?.id,
			role: el?.getAttribute("role"),
			label: el?.getAttribute("aria-label"),
			text: el?.textContent?.trim(),
		};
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
	const login = page.waitForResponse(
		(res) =>
			new URL(res.url()).pathname === "/api/auth/login" &&
			res.request().method() === "POST",
	);
	await page.getByRole("button", { name: "Sign in", exact: true }).click();
	const userId = (await (await login).json()).user?.id;
	assert.ok(Number.isInteger(userId), "signed-in user should have an id");
	await page.waitForURL((url) => url.pathname.startsWith("/board"), {
		timeout: 30_000,
	});
	workspaceId = await pickWorkspace();
	// Pin the workspace so no picker overlay appears if demo has several.
	await page.evaluate(
		(id) => localStorage.setItem("activeWorkspaceId", String(id)),
		workspaceId,
	);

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

	// The one fresh page load: the skip link test needs focus at the top.
	await page.goto(`${BASE_URL}/my-work`);
	await page.getByRole("navigation", { name: "Main" }).first().waitFor();
	await page.evaluate(() => document.fonts.ready);
});

after(async () => {
	if (cardId) {
		await page.request
			.delete(wsApi(`/cards/${cardId}`), { headers: await csrfHeaders() })
			.catch(() => undefined);
	}
	await browser?.close();
});

test("the first Tab reaches the skip link, which moves focus to main", async () => {
	assert.equal(
		(await activeElement()).tag,
		"BODY",
		"focus should start on the page body",
	);
	await page.keyboard.press("Tab");
	const link = await activeElement();
	assert.equal(link.tag, "A");
	assert.equal(link.text, "Skip to main content");
	await page.keyboard.press("Enter");
	await page.waitForFunction(
		() => document.activeElement?.id === "main-content",
	);
});

test("the workspace picker works from the keyboard", async () => {
	const trigger = page.getByRole("button", { name: /^Workspace: / });
	await trigger.focus();
	await page.keyboard.press("ArrowDown");
	const listboxId = await trigger.getAttribute("aria-controls");
	assert.ok(listboxId, "the open picker should name its listbox");
	await page.waitForFunction(
		(id) =>
			document.activeElement?.getAttribute("role") === "option" &&
			document.getElementById(id)?.contains(document.activeElement),
		listboxId,
	);
	// Demo may have one workspace, so End and Home can land on the same option.
	const options = page.locator(`[id="${listboxId}"] [role="option"]`);
	const count = await options.count();
	await page.keyboard.press("End");
	assert.equal(
		await options
			.nth(count - 1)
			.evaluate((el) => el === document.activeElement),
		true,
		"End should focus the last workspace",
	);
	await page.keyboard.press("Home");
	assert.equal(
		await options.first().evaluate((el) => el === document.activeElement),
		true,
		"Home should focus the first workspace",
	);
	await page.keyboard.press("Escape");
	await page.locator(`[id="${listboxId}"]`).waitFor({ state: "detached" });
	assert.match((await activeElement()).label ?? "", /^Workspace: /);
});

test("at 900px the compact rail keeps the Kanban/Agent control usable", async () => {
	await page.setViewportSize({ width: 900, height: 800 });
	try {
		const group = page.getByRole("group", { name: "Mode" });
		await group.waitFor();
		assert.equal(await group.count(), 1);
		const pressed = [];
		for (const name of ["Kanban", "Agent"]) {
			const button = group.getByRole("button", { name, exact: true });
			await expectInViewport(button, `${name} mode button`);
			const box = await button.boundingBox();
			assert.ok(
				box.width >= 39.5 && box.height >= 39.5,
				`${name} mode button is ${box.width}×${box.height}`,
			);
			pressed.push(await button.getAttribute("aria-pressed"));
		}
		assert.deepEqual(pressed.sort(), ["false", "true"]);
		assert.equal(
			await page.getByRole("region", { name: "Starred" }).count(),
			0,
			"Starred should be hidden in the compact rail",
		);
	} finally {
		await page.setViewportSize({ width: 1280, height: 800 });
	}
});

test("at 320×350 List grouping, row properties and their pickers stay on screen", async () => {
	await page.setViewportSize({ width: 320, height: 350 });
	try {
		await navigate("/tracker", "/board");
		await page
			.getByRole("searchbox", { name: "Search tasks", exact: true })
			.fill(CARD_TITLE);
		await page.getByTestId(`tracker-row-${cardKey}`).waitFor();

		const group = page.getByRole("combobox", { name: "Group by" });
		await page.keyboard.press("Tab");
		assert.equal((await activeElement()).label, "Group by");
		await expectInViewport(group, "Group by");
		await group.press("p");
		await group.press("r");
		await group.press("i");
		await page.waitForFunction(
			() =>
				document.querySelector('select[aria-label="Group by"]')?.value ===
				"priority",
		);
		await page
			.getByRole("button", {
				name: `More properties for ${cardKey}`,
				exact: true,
			})
			.focus();
		await page.keyboard.press("Enter");
		const panel = page.getByRole("dialog", {
			name: `More properties for ${cardKey}`,
		});
		await panel.waitFor();
		await expectInViewport(panel, "More properties panel");

		// Labels is the last field, so its list is the one most likely to be
		// cut off by the panel's own scroll area.
		const labels = panel.getByRole("button", { name: "Labels", exact: true });
		await labels.waitFor();
		await labels.click();
		const labelSearch = panel.getByRole("combobox", {
			name: "Change or add labels…",
		});
		await labelSearch.waitFor();
		const searchHandle = await labelSearch.elementHandle();
		const panelHandle = await panel.elementHandle();
		const reachable = await page
			.waitForFunction(
				([input, dialog]) => {
					const r = input.getBoundingClientRect();
					const d = dialog.getBoundingClientRect();
					const x = r.left + r.width / 2;
					const y = r.top + r.height / 2;
					return (
						r.top >= Math.max(0, d.top) &&
						r.bottom <= Math.min(window.innerHeight, d.bottom) &&
						r.left >= 0 &&
						r.right <= window.innerWidth &&
						document.elementFromPoint(x, y) === input
					);
				},
				[searchHandle, panelHandle],
				{ timeout: 5_000 },
			)
			.then(() => true)
			.catch(() => false);
		assert.ok(
			reachable,
			"the Labels search should show inside the properties panel, not cut off",
		);
		await page.keyboard.press("Escape");
		await labelSearch.waitFor({ state: "detached" });
		assert.ok(
			await panel.isVisible(),
			"Escape in the Labels list should close only the list",
		);
		await page.keyboard.press("Escape");
		await panel.waitFor({ state: "detached" });
		await page.getByRole("tab", { name: "Board", exact: true }).click();
	} finally {
		await page.setViewportSize({ width: 1280, height: 800 });
	}
});

test("My Work titles keep room at 320px and at 640px with 200% text", async () => {
	await navigate(`/my-work?q=${encodeURIComponent(CARD_TITLE)}`);
	const title = page.locator(
		`li[data-work-item-key="${cardKey}"] .line-clamp-2`,
	);
	try {
		for (const [width, fontSize] of [
			[320, ""],
			[640, "200%"],
		]) {
			await page.setViewportSize({ width, height: 700 });
			await page.evaluate((size) => {
				document.documentElement.style.fontSize = size;
			}, fontSize);
			await title.waitFor();
			const handle = await title.elementHandle();
			try {
				await page.waitForFunction(
					(el) => el.getBoundingClientRect().width >= 120,
					handle,
					{ timeout: 5_000 },
				);
			} catch {
				const box = await title.boundingBox();
				assert.fail(
					`title is ${box?.width}px wide at ${width}px ${fontSize || "100%"}`,
				);
			}
		}
	} finally {
		await page.evaluate(() => {
			document.documentElement.style.fontSize = "";
		});
		await page.setViewportSize({ width: 1280, height: 800 });
	}
});

test("Notification bell is marked Indonesian and rows say whether they are read", async (t) => {
	await navigate("/messages");
	await page.getByRole("button", { name: /^Notifikasi/ }).click();
	const dialog = page.locator(
		'[role="dialog"][lang="id"][aria-label="Notifikasi"]',
	);
	await dialog.waitFor();
	const rows = dialog.locator("button[data-id][aria-describedby]");
	const emptyText = dialog.getByText("Inbox kamu kosong");
	try {
		await rows.or(emptyText).first().waitFor({ timeout: 15_000 });
		const descriptions = await rows.evaluateAll((rows) =>
			rows.map((row) =>
				row
					.getAttribute("aria-describedby")
					.split(/\s+/)
					.map((id) => document.getElementById(id)?.textContent ?? "")
					.join(" ")
					.trim(),
			),
		);
		if (descriptions.length === 0) {
			t.skip("demo has no notifications in this run");
			return;
		}
		for (const text of descriptions)
			assert.match(text, /^(Belum dibaca|Dibaca),/);
	} finally {
		await page.keyboard.press("Escape");
		await dialog.waitFor({ state: "detached" }).catch(() => {
			// Preserve any earlier failure if cleanup cannot finish.
		});
	}
});

test("the Dashboard WIP chart has a name and a weekly data table", async () => {
	await navigate("/dashboard");
	const chart = page.locator('svg[aria-label="Work in progress"]');
	await chart.waitFor({ timeout: 15_000 });
	const summary = page.locator("summary", {
		hasText: "for Work in progress",
	});
	await summary.waitFor();
	await chart.focus();
	await page.keyboard.press("Tab");
	assert.equal(
		(await activeElement()).tag,
		"SUMMARY",
		"Tab from the chart should reach its data toggle",
	);
	await page.keyboard.press("Enter");
	await page
		.getByRole("table", { name: "Work in progress: weekly data" })
		.waitFor();
});
