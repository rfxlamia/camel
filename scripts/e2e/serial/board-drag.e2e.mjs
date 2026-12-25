// End-to-end check of #287: a card dragged over the gap between two adjacent
// Board columns stays put instead of flickering between them, and a card
// dropped clearly inside the next column lands there.
//
// It uses its own throwaway workspace (two columns, cards of uneven height),
// so it lives in scripts/e2e/serial/ and is not part of `npm run test:e2e`.
// The other e2e files expect the demo user to have one workspace, so run
// `npm run test:e2e` first, then this script.
//
// Needs a running Camel (client + server) with the seeded demo account able to
// sign in, as the UI screenshots workflow sets up. Browsers come from
// E2E_BROWSERS (comma separated, default chromium; webkit is closest to Safari).
// Usage: BASE_URL=http://127.0.0.1:5173 E2E_BROWSERS=chromium,webkit npm run test:e2e:serial

import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, webkit } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const USERNAME = process.env.DEMO_USERNAME ?? "demo";
const PASSWORD = process.env.DEMO_PASSWORD ?? "password";
const BROWSERS = { chromium, webkit };
const browserNames = (process.env.E2E_BROWSERS ?? "chromium")
	.split(",")
	.map((name) => name.trim())
	.filter(Boolean);

const filler = (label, n) =>
	`${label} ${Array.from({ length: n }, () => "filler").join(" ")}`;

// Uneven card heights, like a layout where plain closestCorners flickered.
const DRAGGED = `Drag me across ${filler("", 12).trim()}`;
const SOURCE_TITLES = [
	DRAGGED,
	filler("Source two", 7),
	filler("Source three", 9),
	filler("Source four", 16),
	filler("Source five", 5),
];
const TARGET_TITLES = [filler("Target one", 12), filler("Target two", 2)];

async function csrfHeaders(context) {
	const cookies = await context.cookies(BASE_URL);
	const token = cookies.find((cookie) => cookie.name === "csrf_token")?.value;
	return token ? { "X-CSRF-Token": decodeURIComponent(token) } : {};
}

// Which column section holds the card in the board itself (not the overlay),
// read every animation frame for `ms`.
function sampleColumns(page, title, ms) {
	return page.evaluate(
		([cardTitle, duration]) =>
			new Promise((resolve) => {
				const seen = [];
				const end = performance.now() + duration;
				const tick = () => {
					const section = [...document.querySelectorAll("main section")].find(
						(s) => s.textContent?.includes(cardTitle),
					);
					seen.push(section?.querySelector("h2")?.textContent ?? null);
					if (performance.now() < end) requestAnimationFrame(tick);
					else resolve(seen);
				};
				requestAnimationFrame(tick);
			}),
		[title, ms],
	);
}

const changes = (seen) => seen.filter((v, i) => i > 0 && v !== seen[i - 1]);

for (const name of browserNames) {
	test(`${name}: a card held over the gap between columns does not flicker`, async () => {
		const launcher = BROWSERS[name];
		assert.ok(launcher, `unknown browser in E2E_BROWSERS: ${name}`);
		const browser = await launcher.launch();
		const context = await browser.newContext({
			viewport: { width: 1280, height: 900 },
		});
		const page = await context.newPage();
		const stamp = `${Date.now()}-${name}`;
		let workspaceId;
		try {
			await page.goto(`${BASE_URL}/login`);
			await page.getByPlaceholder("Username").fill(USERNAME);
			await page.getByPlaceholder("Password").fill(PASSWORD);
			await page.getByRole("button", { name: "Sign in", exact: true }).click();
			await page.waitForURL((url) => url.pathname.startsWith("/board"), {
				timeout: 30_000,
			});

			const headers = await csrfHeaders(context);
			const ws = await page.request.post(`${BASE_URL}/api/workspaces`, {
				headers,
				data: { name: `E2E drag ${stamp}` },
			});
			assert.equal(ws.status(), 201, "creating the test workspace succeeds");
			workspaceId = (await ws.json()).id;
			const wsApi = (path) =>
				`${BASE_URL}/api/workspaces/${workspaceId}${path}`;

			const column = async (title) => {
				const res = await page.request.post(wsApi("/columns"), {
					headers,
					data: { title },
				});
				assert.equal(res.status(), 201, `creating column ${title} succeeds`);
				return (await res.json()).id;
			};
			const sourceId = await column("Drag source");
			const targetId = await column("Drag target");
			const card = async (columnId, title) => {
				const res = await page.request.post(wsApi("/cards"), {
					headers,
					data: { columnId, title },
				});
				assert.equal(res.status(), 201, "creating a test card succeeds");
				return (await res.json()).id;
			};
			for (const title of SOURCE_TITLES) await card(sourceId, title);
			for (const title of TARGET_TITLES) await card(targetId, title);
			const dragged = DRAGGED;
			const draggedId = (
				await (await page.request.get(wsApi("/board"))).json()
			).columns
				.find((c) => c.id === sourceId)
				.cards.find((c) => c.title === dragged).id;

			await page.evaluate(
				(id) => localStorage.setItem("activeWorkspaceId", String(id)),
				workspaceId,
			);
			await page.goto(`${BASE_URL}/board`);
			// By region name: the warning about a missing Done column (#472) is
			// also a section, and it lists the column titles.
			const source = page.getByRole("region", {
				name: "Drag source",
				exact: true,
			});
			const target = page.getByRole("region", {
				name: "Drag target",
				exact: true,
			});
			await source.getByRole("button", { name: dragged }).first().waitFor();
			await target.waitFor();
			const cardBox = await source
				.getByRole("button", { name: dragged })
				.first()
				.boundingBox();
			const sourceBox = await source.boundingBox();
			const targetBox = await target.boundingBox();
			assert.ok(cardBox && sourceBox && targetBox, "the board is on screen");

			// Pick the card up at its centre.
			const startX = cardBox.x + cardBox.width / 2;
			const startY = cardBox.y + cardBox.height / 2;
			await page.mouse.move(startX, startY);
			await page.mouse.down();
			await page.mouse.move(startX + 10, startY, { steps: 3 });

			// Hold still at points across the gap and the columns' edges.
			const left = sourceBox.x + sourceBox.width - 20;
			const right = targetBox.x + 20;
			const flips = [];
			for (const y of [startY, startY + 120, startY + 240]) {
				for (let i = 0; i <= 6; i++) {
					const x = left + ((right - left) * i) / 6;
					await page.mouse.move(x, y, { steps: 4 });
					await page.waitForTimeout(150);
					// One late move after arriving is fine; flicker keeps moving.
					const seen = await sampleColumns(page, dragged, 600);
					if (changes(seen).length > 1)
						flips.push({ x, y, moves: changes(seen).length });
				}
			}
			assert.deepEqual(
				flips,
				[],
				"the card does not keep switching columns while held still",
			);

			// Clearly inside the next column, then drop.
			await page.mouse.move(targetBox.x + targetBox.width / 2, startY, {
				steps: 8,
			});
			await page.waitForTimeout(150);
			const moved = page.waitForResponse(
				(res) =>
					res.request().method() === "POST" &&
					new URL(res.url()).pathname.endsWith(`/cards/${draggedId}/move`),
			);
			await page.mouse.up();
			assert.equal((await moved).status(), 200, "saving the drop succeeds");

			const board = await (await page.request.get(wsApi("/board"))).json();
			const landed = board.columns.find((c) =>
				c.cards.some((card) => card.id === draggedId),
			);
			assert.equal(
				landed?.id,
				targetId,
				"the card is saved in the target column",
			);
		} finally {
			if (workspaceId) {
				await page.request
					.delete(`${BASE_URL}/api/workspaces/${workspaceId}`, {
						headers: await csrfHeaders(context),
					})
					.catch(() => undefined);
			}
			await browser.close();
		}
	});
}
