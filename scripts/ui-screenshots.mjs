#!/usr/bin/env node
// Takes screenshots of Camel's main pages for a pull request comment.
//
// Signs in as the seeded demo account (server/src/db/seed.ts), visits each
// page in PAGES, then seeds and shoots the #237 collaboration views
// (scripts/ui-screenshots-collab.mjs, with a teammate the workflow adds), and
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
	{ name: "inbox", path: "/inbox", title: "Inbox" },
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
