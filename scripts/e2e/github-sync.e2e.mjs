// End-to-end check of GitHub issue sync (#269): a signed `issues.opened`
// webhook for the connected repo creates a card that shows on the board, a
// repeated delivery is ignored, and Settings shows the connected repo.
//
// Needs a running Camel (client + server) whose server has
// GITHUB_WEBHOOK_SECRET set, and a github_repo_connections row for the demo
// workspace with repo id GITHUB_E2E_REPO_ID, as the UI screenshots workflow
// sets up. Without the secret the suite is skipped locally and fails in CI.
// Usage: BASE_URL=http://127.0.0.1:5173 GITHUB_WEBHOOK_SECRET=... npm run test:e2e

import assert from "node:assert/strict";
import { createHmac, randomInt, randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const USERNAME = process.env.DEMO_USERNAME ?? "demo";
const PASSWORD = process.env.DEMO_PASSWORD ?? "password";
const SECRET = process.env.GITHUB_WEBHOOK_SECRET;
const REPO_ID = Number(process.env.GITHUB_E2E_REPO_ID ?? 269000269);
const REPO_NAME = "camel-e2e/issue-sync";

const skip = !SECRET && !process.env.CI ? "GITHUB_WEBHOOK_SECRET unset" : false;

/** POST one webhook the way GitHub does: the exact body bytes are signed. */
async function sendWebhook(payload, deliveryId) {
	const body = JSON.stringify(payload);
	const signature = `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`;
	const res = await fetch(`${BASE_URL}/api/github/webhook`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			"x-github-event": "issues",
			"x-github-delivery": deliveryId,
			"x-hub-signature-256": signature,
		},
		body,
	});
	return { status: res.status, json: await res.json() };
}

describe("GitHub issue sync", { skip }, () => {
	let browser;
	let page;

	before(async () => {
		assert.ok(SECRET, "GITHUB_WEBHOOK_SECRET must be set in CI");
		browser = await chromium.launch();
		const context = await browser.newContext({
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
	});

	after(async () => {
		await browser?.close();
	});

	test("a signed opened webhook puts the issue on the board once", async () => {
		// Below 2^31: the issue number is stored as a Postgres INTEGER.
		const number = randomInt(1, 2 ** 31 - 1);
		const title = `GitHub sync e2e ${randomUUID().slice(0, 8)}`;
		const payload = {
			action: "opened",
			issue: {
				number,
				title,
				body: "Opened by the e2e test.",
				html_url: `https://github.com/${REPO_NAME}/issues/${number}`,
			},
			repository: { id: REPO_ID },
		};
		const deliveryId = randomUUID();

		const first = await sendWebhook(payload, deliveryId);
		assert.equal(first.status, 200);
		assert.deepEqual(first.json, { ok: true });

		const again = await sendWebhook(payload, deliveryId);
		assert.equal(again.status, 200);
		assert.deepEqual(again.json, { duplicate: true });

		await page.goto(`${BASE_URL}/board`);
		await page.getByText(title, { exact: true }).first().waitFor();
	});

	test("Settings shows the connected repository", async () => {
		await page.goto(`${BASE_URL}/settings`);
		await page.getByText(`Connected to ${REPO_NAME} by`).waitFor();
	});
});
