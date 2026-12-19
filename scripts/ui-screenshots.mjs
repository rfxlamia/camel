#!/usr/bin/env node
// Takes screenshots of Camel's main pages for a pull request comment.
//
// Signs in as the seeded demo account (server/src/db/seed.ts), visits each
// page in PAGES, then seeds and shoots the #237 collaboration views
// (scripts/ui-screenshots-collab.mjs, with a teammate the workflow adds) and
// the Focus page (scripts/ui-screenshots-focus.mjs), and
// writes one PNG per shot plus manifest.json to OUT_DIR.
// No model is involved: the same steps run on every pull request.
//
// Usage: BASE_URL=http://127.0.0.1:5173 OUT_DIR=ui-screenshots-out \
//   node scripts/ui-screenshots.mjs
//
// Exits 1 when sign-in fails. A page that fails on its own is recorded in the
// manifest with its error and the run goes on to the next page.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { shootCollaboration } from "./ui-screenshots-collab.mjs";
import { shootFocus } from "./ui-screenshots-focus.mjs";

const BASE_URL = (process.env.BASE_URL ?? "http://127.0.0.1:5173").replace(
	/\/$/,
	"",
);
const OUT_DIR = process.env.OUT_DIR ?? "ui-screenshots-out";
const USERNAME = process.env.DEMO_USERNAME ?? "demo";
const PASSWORD = process.env.DEMO_PASSWORD ?? "password";
// Signs in with the demo password; the workflow adds it in its CI database.
const TEAMMATE = process.env.TEAMMATE_USERNAME ?? "sinta";
// Time for data to load after navigation. The app keeps an SSE stream open,
// so the network never goes idle and cannot be waited on.
const SETTLE_MS = Number(process.env.SETTLE_MS ?? 2000);

/** Pages shown after signing in, in comment order. */
const PAGES = [
	{ name: "board", path: "/board", title: "Board" },
	{ name: "my-work", path: "/my-work", title: "My work" },
	{ name: "dashboard", path: "/dashboard", title: "Dashboard" },
	{ name: "tracker", path: "/tracker", title: "Tracker" },
	{ name: "messages", path: "/messages", title: "Messages" },
	{
		name: "settings-avatar",
		path: "/settings",
		title: "Settings: avatar",
		// Section heading to bring into view before the shot.
		scrollTo: "Your avatar",
	},
];

const shots = [];
let index = 0;

async function capture(page, name, title) {
	index += 1;
	const file = `${String(index).padStart(2, "0")}-${name}.png`;
	await page.screenshot({ path: join(OUT_DIR, file) });
	shots.push({ name, title, file, url: new URL(page.url()).pathname });
	console.log(`captured ${file} (${new URL(page.url()).pathname})`);
}

async function settle(page) {
	await page.waitForLoadState("load");
	await page.waitForTimeout(SETTLE_MS);
}

/**
 * Shared form controls (#362): Members in Apple dark, then Members and the
 * Board filters on a 375px phone, then the My Work toolbar, the Board column
 * settings, a card panel, the Tracker list and its Group by picker in Apple
 * dark (reached through the sidebar, so no extra page load). Restores the
 * viewport and Pastel after.
 */
async function shootFormControls(page, errors) {
	const dialog = page.getByRole("dialog", { name: "Settings" });
	const invite = () =>
		page
			.getByRole("banner")
			.getByRole("button", { name: "Invite", exact: true })
			.click();
	try {
		await page.goto(`${BASE_URL}/board`);
		await settle(page);
		await invite();
		await dialog
			.getByRole("button", { name: "Appearance", exact: true })
			.click();
		await dialog.getByRole("radio", { name: "Apple" }).check();
		await dialog.getByRole("radio", { name: "Dark" }).check();
		await dialog.getByRole("button", { name: "Members", exact: true }).click();
		await page.waitForTimeout(500);
		await capture(page, "settings-members-apple-dark", "Members: Apple dark");

		await page.setViewportSize({ width: 375, height: 800 });
		await page.waitForTimeout(500);
		await capture(page, "settings-members-375", "Members: 375px");

		await dialog.getByRole("button", { name: "Close settings" }).click();
		await page.getByRole("button", { name: /^Filters/ }).click();
		await page.getByRole("group", { name: "Filter cards" }).waitFor();
		await page.waitForTimeout(500);
		await capture(page, "board-filters-375", "Board filters: 375px");

		await page.keyboard.press("Escape");
		await page
			.getByRole("group", { name: "Filter cards" })
			.waitFor({ state: "detached" });
		await page.setViewportSize({ width: 1280, height: 800 });
		await page
			.getByRole("navigation", { name: "Main" })
			.first()
			.getByRole("link", { name: /^My Work\b/ })
			.click();
		await page.getByRole("searchbox", { name: "Search My Work" }).waitFor();
		await page.waitForTimeout(500);
		await capture(
			page,
			"my-work-toolbar-apple-dark",
			"My Work toolbar: Apple dark",
		);

		// #362 wave 3: Board column settings and the card panel, still Apple dark.
		await page
			.getByRole("navigation", { name: "Main" })
			.first()
			.getByRole("link", { name: "Board", exact: true })
			.click();
		await page.getByRole("button", { name: /^Filters/ }).waitFor();
		const editColumn = page
			.getByRole("button", { name: /^Edit .+ column$/ })
			.first();
		await editColumn.click();
		await page
			.getByRole("textbox", { name: "Column name", exact: true })
			.first()
			.waitFor();
		await page.waitForTimeout(500);
		await capture(
			page,
			"board-column-settings-apple-dark",
			"Board column settings: Apple dark",
		);
		await editColumn.click();

		const openDetails = page
			.getByRole("button", { name: /^Open details for / })
			.first();
		const cardTitle = (
			(await openDetails.getAttribute("aria-label")) ?? ""
		).replace(/^Open details for /, "");
		const card = page
			.locator('[aria-roledescription="sortable"]', { has: openDetails })
			.first();
		const revealed = card.locator("[data-card-details-reveal][data-revealed]");
		if ((await revealed.count()) === 0)
			await card.getByText(cardTitle, { exact: true }).first().click();
		await revealed.waitFor({ state: "attached" });
		await openDetails.click();
		const panel = page.getByRole("dialog", { name: /^Card details: / });
		await panel.getByRole("textbox", { name: "Title", exact: true }).waitFor();
		await page.waitForTimeout(500);
		await capture(
			page,
			"board-card-panel-apple-dark",
			"Board card panel: Apple dark",
		);
		await panel.getByRole("button", { name: "Close panel" }).click();
		await panel.waitFor({ state: "detached" });

		// #362 wave 4: the Tracker list and its Group by picker, still Apple dark.
		await page
			.getByRole("navigation", { name: "Main" })
			.first()
			.getByRole("link", { name: "Tracker", exact: true })
			.click();
		await page
			.getByRole("searchbox", { name: "Search tracker items" })
			.waitFor();
		await page.waitForTimeout(500);
		await capture(page, "tracker-list-apple-dark", "Tracker list: Apple dark");
		await page.getByRole("button", { name: /^Group by: / }).click();
		const groupBySearch = page.getByRole("combobox", {
			name: "Group by…",
			exact: true,
		});
		await groupBySearch.waitFor();
		await page.waitForTimeout(500);
		await capture(
			page,
			"tracker-picker-apple-dark",
			"Tracker Group by picker: Apple dark",
		);
		await groupBySearch.press("Escape");
		await groupBySearch.waitFor({ state: "detached" });

		// #362 wave 5: the global search (Cmd K) field, still Apple dark.
		await page
			.getByRole("button", {
				name: "Search tasks, projects and pages",
				exact: true,
			})
			.first()
			.click();
		const globalSearch = page.getByRole("combobox", {
			name: "Search tasks, projects and pages",
			exact: true,
		});
		await globalSearch.waitFor();
		await page.waitForTimeout(500);
		await capture(
			page,
			"global-search-apple-dark",
			"Global search: Apple dark",
		);
		await globalSearch.press("Escape");
	} catch (error) {
		errors.push({
			name: "form-controls",
			error: String(error?.message ?? error),
		});
	}
	await page.setViewportSize({ width: 1280, height: 800 });
	try {
		await page.goto(`${BASE_URL}/board`);
		await settle(page);
		await invite();
		await dialog
			.getByRole("button", { name: "Appearance", exact: true })
			.click();
		await dialog.getByRole("radio", { name: "Pastel" }).check();
	} catch {
		// Fall back to the stored default so later shots stay in Pastel.
		await page.evaluate(() => {
			for (const key of Object.keys(localStorage))
				if (key.startsWith("camel:theme")) localStorage.removeItem(key);
		});
	}
}

async function main() {
	await mkdir(OUT_DIR, { recursive: true });
	const browser = await chromium.launch();
	const context = await browser.newContext({
		viewport: { width: 1280, height: 800 },
		deviceScaleFactor: 1,
		colorScheme: "light",
		reducedMotion: "reduce",
	});
	const page = await context.newPage();
	const errors = [];
	let signedIn = false;

	try {
		await page.goto(`${BASE_URL}/`);
		await settle(page);
		await capture(page, "landing", "Landing page");

		await page.goto(`${BASE_URL}/login`);
		// #362 wave 5b: the sign-in fields on the shared controls.
		try {
			await page.getByPlaceholder("Username").waitFor();
			await capture(page, "sign-in", "Sign in");
		} catch (error) {
			errors.push({
				name: "sign-in-page",
				error: String(error?.message ?? error),
			});
		}
		await page.getByPlaceholder("Username").fill(USERNAME);
		await page.getByPlaceholder("Password").fill(PASSWORD);
		await page.getByRole("button", { name: "Sign in", exact: true }).click();
		await page.waitForURL((url) => url.pathname.startsWith("/board"), {
			timeout: 30_000,
		});
		signedIn = true;
		console.log("signed in as the demo account");
	} catch (error) {
		errors.push({ name: "sign-in", error: String(error?.message ?? error) });
		await capture(page, "sign-in-failed", "Sign-in failed").catch(
			(shotError) => {
				console.error(`could not capture the failed sign-in: ${shotError}`);
			},
		);
	}

	if (signedIn) {
		for (const target of PAGES) {
			try {
				await page.goto(`${BASE_URL}${target.path}`);
				await settle(page);
				if (target.scrollTo) {
					await page
						.getByText(target.scrollTo, { exact: true })
						.first()
						.scrollIntoViewIfNeeded();
					await page.waitForTimeout(500);
				}
				await capture(page, target.name, target.title);
			} catch (error) {
				errors.push({
					name: target.name,
					error: String(error?.message ?? error),
				});
			}
		}
		try {
			await shootCollaboration({
				browser,
				page,
				baseUrl: BASE_URL,
				teammate: { username: TEAMMATE, password: PASSWORD },
				capture,
				settle,
				errors,
			});
		} catch (error) {
			errors.push({
				name: "collaboration",
				error: String(error?.message ?? error),
			});
		}
		await shootFormControls(page, errors);
		// Last, so no other shot shows a live focus session.
		try {
			await shootFocus({ page, baseUrl: BASE_URL, capture, settle, errors });
		} catch (error) {
			errors.push({ name: "focus", error: String(error?.message ?? error) });
		}
	}

	await browser.close();
	await writeFile(
		join(OUT_DIR, "manifest.json"),
		`${JSON.stringify({ baseUrl: BASE_URL, signedIn, shots, errors }, null, 2)}\n`,
	);
	for (const { name, error } of errors) {
		console.error(
			`::warning title=Screenshot ${name} failed::${error.split("\n")[0]}`,
		);
	}
	if (!signedIn) process.exitCode = 1;
}

await main();
