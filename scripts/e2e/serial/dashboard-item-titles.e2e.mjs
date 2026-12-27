// End-to-end check of #503: on a phone, a task title in the Dashboard item
// lists keeps a readable width next to its project, status, priority and due
// date, and is never cut in the middle of a letter. On a desktop screen the
// row stays on one line.
//
// It measures what is on screen, because the bug is a layout bug: unit tests
// have no layout. It reads the Overdue list, which shares its row with the
// Aging list and with a member's items in Workload.
//
// It lives in scripts/e2e/serial/ for the auth budget, see
// planning-preset.e2e.mjs. Browsers come from E2E_BROWSERS (comma separated,
// default chromium; webkit is closest to Safari). With SHOTS_DIR set, it saves
// a picture of the list there.
//
// Needs a running Camel (client + server) with the seeded demo account able to
// sign in, as the UI screenshots workflow sets up.
// Usage: BASE_URL=http://127.0.0.1:5173 E2E_BROWSERS=chromium,webkit npm run test:e2e:serial

import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { chromium, webkit } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const USERNAME = process.env.DEMO_USERNAME ?? "demo";
const PASSWORD = process.env.DEMO_PASSWORD ?? "password";
const SHOTS_DIR = process.env.SHOTS_DIR;
const BROWSERS = { chromium, webkit };
const browserNames = (process.env.E2E_BROWSERS ?? "chromium")
	.split(",")
	.map((name) => name.trim())
	.filter(Boolean);

/** Short, so the details fit beside the key and used to squeeze the title. */
const PROJECT = "Website";
/** Longer than a phone's row, so it has to wrap inside it. */
const LONG_PROJECT = "Spring campaign with the Jakarta and Lampung partners";
/** Too long for what is left beside the details, short enough for two lines. */
const TITLE = "Draft the spring newsletter for partners";
/** Too long for any row. Its task sits in the long project. */
const ENDLESS = Array.from({ length: 6 }, () => TITLE).join(" and ");
/** Sub-pixel rounding. */
const SLACK = 1;

const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000)
	.toISOString()
	.slice(0, 10);

/** Where a row's parts are on screen, and how its title is cut. */
function measureRow(link) {
	const box = (el) => {
		const { left, right, top, bottom, width, height } =
			el.getBoundingClientRect();
		return { left, right, top, bottom, width, height };
	};
	const row = link.closest("li");
	const textNode = document
		.createTreeWalker(link, NodeFilter.SHOW_TEXT)
		.nextNode();
	const range = document.createRange();
	range.selectNodeContents(textNode);
	const holder = textNode.parentElement;
	const style = getComputedStyle(holder);
	return {
		row: box(row),
		link: box(link),
		// Clipped text still has its boxes, outside the link.
		text: box(range),
		parts: [...row.querySelectorAll("span")]
			.filter((el) => el.childElementCount === 0 && !link.contains(el))
			.map((el) => ({ text: el.textContent, ...box(el) })),
		cut:
			holder.scrollWidth > holder.clientWidth ||
			holder.scrollHeight > holder.clientHeight,
		// text-overflow does nothing for text that sits right in a flex box.
		ellipsis:
			!style.display.includes("flex") &&
			(style.webkitLineClamp !== "none" || style.textOverflow === "ellipsis"),
	};
}

const inside = (inner, outer) =>
	inner.left >= outer.left - SLACK &&
	inner.right <= outer.right + SLACK &&
	inner.top >= outer.top - SLACK &&
	inner.bottom <= outer.bottom + SLACK;

for (const name of browserNames) {
	describe(name, () => {
		let browser;
		let phone;
		let desktop;
		/** The title link of an item in the open Overdue list, per page. */
		let onPhone;
		let onDesktop;
		let api;
		const projects = [];
		let task;
		let endless;

		/** Opens the Overdue list on the Dashboard the page is on. */
		async function openOverdue(page) {
			const section = page.getByRole("region", { name: "Needs attention" });
			await section.getByRole("button", { name: /^Overdue/ }).click();
			const list = section.getByRole("list", { name: "Overdue items" });
			await list.waitFor();
			return (item) => list.locator(`a[href="/dashboard?task=${item.key}"]`);
		}

		before(async () => {
			const launcher = BROWSERS[name];
			assert.ok(launcher, `unknown browser in E2E_BROWSERS: ${name}`);
			browser = await launcher.launch();
			const context = await browser.newContext({
				viewport: { width: 375, height: 812 },
				isMobile: true,
				hasTouch: true,
				reducedMotion: "reduce",
			});
			phone = await context.newPage();
			await phone.goto(`${BASE_URL}/login`);
			await phone.getByPlaceholder("Username").fill(USERNAME);
			await phone.getByPlaceholder("Password").fill(PASSWORD);
			await phone.getByRole("button", { name: "Sign in", exact: true }).click();
			await phone.waitForURL((url) => url.pathname.startsWith("/board"), {
				timeout: 30_000,
			});

			const cookies = await context.cookies(BASE_URL);
			const token = cookies.find(({ name }) => name === "csrf_token")?.value;
			const headers = token
				? { "X-CSRF-Token": decodeURIComponent(token) }
				: {};
			const res = await phone.request.get(`${BASE_URL}/api/workspaces`);
			assert.equal(res.status(), 200);
			const workspaceId = (await res.json()).workspaces[0].id;
			api = async (method, path, data) => {
				const answer = await phone.request.fetch(
					`${BASE_URL}/api/workspaces/${workspaceId}${path}`,
					{ method, headers, data },
				);
				assert.ok(
					answer.ok(),
					`${method} ${path}: ${answer.status()} ${await answer.text()}`,
				);
				return answer.status() === 204 ? null : answer.json();
			};

			const [priority] = await api(
				"GET",
				"/tracker/vocabularies?kind=priority",
			);
			const create = async (title, name) => {
				const project = await api("POST", "/tracker/projects", { name });
				projects.push(project);
				return api("POST", "/tracker/items", {
					title,
					projectId: project.id,
					priorityId: priority.id,
					endDate: tenDaysAgo,
				});
			};
			task = await create(TITLE, PROJECT);
			endless = await create(ENDLESS, LONG_PROJECT);

			// The same session on a computer, without a second sign-in.
			desktop = await (
				await browser.newContext({
					viewport: { width: 1280, height: 800 },
					storageState: await context.storageState(),
				})
			).newPage();

			// Each list opens once for all tests, and the phone gets there without
			// a page load: page loads count toward the auth budget.
			await phone.evaluate(() => {
				history.pushState({}, "", "/dashboard");
				dispatchEvent(new PopStateEvent("popstate"));
			});
			onPhone = await openOverdue(phone);
			await desktop.goto(`${BASE_URL}/dashboard`);
			onDesktop = await openOverdue(desktop);
		});

		after(async () => {
			for (const item of [task, endless]) {
				if (item)
					await api("DELETE", `/cards/${item.id}`).catch(() => undefined);
			}
			for (const project of projects)
				await api("DELETE", `/tracker/projects/${project.id}`).catch(
					() => undefined,
				);
			await browser?.close();
		});

		test("on a phone the title and its details are readable", async () => {
			await onPhone(task).scrollIntoViewIfNeeded();
			if (SHOTS_DIR) {
				await phone
					.getByRole("region", { name: "Needs attention" })
					.screenshot({
						path: join(SHOTS_DIR, `e2e-dashboard-item-titles-${name}.png`),
					});
			}
			const { row, link, text } = await onPhone(task).evaluate(measureRow);
			assert.ok(
				link.width >= row.width / 2,
				`the title gets ${link.width}px of a ${row.width}px row`,
			);
			assert.ok(
				inside(text, link),
				`the whole title shows: ${JSON.stringify({ text, link })}`,
			);
			for (const [item, project] of [
				[task, PROJECT],
				[endless, LONG_PROJECT],
			]) {
				const { row, parts } = await onPhone(item).evaluate(measureRow);
				// Key, project, status, priority and due date.
				assert.equal(parts.length, 5, JSON.stringify(parts));
				assert.equal(parts[1].text, project);
				for (const part of parts)
					assert.ok(inside(part, row), `${part.text} stays in the row`);
			}
		});

		test("a title too long for the row ends with an ellipsis", async () => {
			for (const title of [onPhone, onDesktop]) {
				const { link, text, cut, ellipsis } =
					await title(endless).evaluate(measureRow);
				assert.ok(cut, "the title does not fit");
				assert.ok(ellipsis, "the cut title shows an ellipsis");
				assert.ok(text.right <= link.right + SLACK, "no letter is cut");
			}
		});

		test("on a phone the title is at least 44px tall to tap", async () => {
			assert.ok(
				await phone.evaluate(() => matchMedia("(any-pointer: coarse)").matches),
				"touch emulation should make (any-pointer: coarse) match",
			);
			const { link } = await onPhone(task).evaluate(measureRow);
			assert.ok(link.height >= 44, `${link.height}px`);
		});

		test("on a desktop screen the row stays on one line", async () => {
			for (const item of [task, endless]) {
				const { link, parts } = await onDesktop(item).evaluate(measureRow);
				const middle = (box) => (box.top + box.bottom) / 2;
				for (const part of parts)
					assert.ok(
						Math.abs(middle(part) - middle(link)) <= 2,
						`${part.text} is on the title's line`,
					);
				assert.ok(link.height < 30, `one line of title: ${link.height}px`);
				// The title takes all the room between the key and the details.
				const [key, firstDetail] = parts;
				assert.ok(link.left - key.right <= 12 + SLACK);
				assert.ok(firstDetail.left - link.right <= 12 + SLACK);
			}
		});
	});
}
