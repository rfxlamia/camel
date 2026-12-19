// End-to-end check of workspace invite links: the owner creates a link, a brand
// new person registers from it and is not added until they click Join Workspace,
// an existing person signs in from it, and a revoked link cannot be joined.
//
// Needs a running Camel (client + server) with the seeded demo account, and
// DATABASE_URL for that stack's OWN database: a password account can only be
// verified through an OAuth round trip, so the test marks new accounts
// verified directly, then reloads "/" the way the OAuth return does.
// Usage: BASE_URL=http://127.0.0.1:5173 DATABASE_URL=... node --test scripts/e2e/invite-link.e2e.mjs

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import pg from "pg";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const OWNER = process.env.DEMO_USERNAME ?? "demo";
const PASSWORD = process.env.DEMO_PASSWORD ?? "password";
const stamp = Date.now().toString(36);
const NEWBIE = `invnew${stamp}`;
const OLDTIMER = `invold${stamp}`;

let browser;
let owner;
let workspaceId;
let token;

async function csrf(context) {
	const cookies = await context.cookies(BASE_URL);
	const value = cookies.find((c) => c.name === "csrf_token")?.value;
	return value ? { "X-CSRF-Token": decodeURIComponent(value) } : {};
}

async function signIn(page, username) {
	await page.getByRole("heading", { name: "Welcome back" }).waitFor();
	await page.getByPlaceholder("Username").fill(username);
	await page.getByPlaceholder("Password").fill(PASSWORD);
	await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function register(page, username) {
	await page.waitForURL((u) => u.pathname === "/signup");
	await page.getByRole("heading", { name: "Create your account" }).waitFor();
	await page.getByPlaceholder("Username").fill(username);
	await page.getByPlaceholder("At least 8 characters").fill(PASSWORD);
	await page.locator('form button[type="submit"]').click();
}

async function markVerified(username) {
	const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
	await client.connect();
	try {
		await client.query(
			"UPDATE users SET email_verified = true WHERE username = $1",
			[username],
		);
	} finally {
		await client.end();
	}
}

async function isMember(context, wsId) {
	const res = await context.request.get(`${BASE_URL}/api/workspaces`);
	const body = await res.json();
	return body.workspaces.some((w) => w.id === wsId);
}

before(async () => {
	browser = await chromium.launch();
	const ctx = await browser.newContext();
	const page = await ctx.newPage();
	await page.goto(`${BASE_URL}/login`);
	await signIn(page, OWNER);
	await page.waitForURL((u) => u.pathname.startsWith("/board"), {
		timeout: 30_000,
	});
	const list = await (
		await ctx.request.get(`${BASE_URL}/api/workspaces`)
	).json();
	workspaceId = list.workspaces.find((w) => w.role === "owner").id;
	owner = { ctx, page };
	const res = await ctx.request.post(
		`${BASE_URL}/api/workspaces/${workspaceId}/invite-link`,
		{ headers: await csrf(ctx) },
	);
	assert.equal(res.status(), 201);
	token = (await res.json()).link.token;
});

after(async () => {
	await browser?.close();
});

test("a new person registers from the link, is not added, then joins on click", async () => {
	const ctx = await browser.newContext();
	const page = await ctx.newPage();
	await page.goto(`${BASE_URL}/invite/${token}`);
	await page
		.getByRole("heading", { name: /invited to a Camel workspace/i })
		.waitFor();
	await page.getByRole("link", { name: "Create account" }).click();
	await register(page, NEWBIE);
	await page.getByRole("heading", { name: "Verify your email" }).waitFor();
	await markVerified(NEWBIE);
	await page.goto(`${BASE_URL}/`);

	await page.waitForURL((u) => u.pathname === `/invite/${token}`, {
		timeout: 30_000,
	});
	const join = page.getByRole("button", { name: "Join Workspace" });
	await join.waitFor();
	assert.equal(await isMember(ctx, workspaceId), false, "not a member yet");

	await join.click();
	await page.waitForURL((u) => u.pathname.startsWith("/board"), {
		timeout: 30_000,
	});
	assert.equal(await isMember(ctx, workspaceId), true, "member after Join");
	const members = await (
		await owner.ctx.request.get(
			`${BASE_URL}/api/workspaces/${workspaceId}/members`,
		)
	).json();
	assert.equal(
		members.members.find((m) => m.username === NEWBIE)?.role,
		"member",
	);
	await ctx.close();
});

test("an existing person signs in from the link and lands on the invite", async () => {
	// Create the account first, in a separate context, so they are not signed in.
	const setup = await browser.newContext();
	const sp = await setup.newPage();
	await sp.goto(`${BASE_URL}/signup`);
	await register(sp, OLDTIMER);
	await sp.getByRole("heading", { name: "Verify your email" }).waitFor();
	await markVerified(OLDTIMER);
	await sp.goto(`${BASE_URL}/`);
	await sp.waitForURL((u) => u.pathname.startsWith("/board"), {
		timeout: 30_000,
	});
	await setup.close();

	const ctx = await browser.newContext();
	const page = await ctx.newPage();
	await page.goto(`${BASE_URL}/invite/${token}`);
	await page.getByRole("link", { name: "Sign in" }).click();
	await signIn(page, OLDTIMER);
	await page.waitForURL((u) => u.pathname === `/invite/${token}`, {
		timeout: 30_000,
	});
	await page.getByRole("button", { name: "Join Workspace" }).waitFor();
	assert.equal(await isMember(ctx, workspaceId), false);
	await ctx.close();
});

test("a link opened before it was revoked cannot be joined", async () => {
	const ctx = await browser.newContext();
	const page = await ctx.newPage();
	await page.goto(`${BASE_URL}/login`);
	await signIn(page, OLDTIMER);
	await page.waitForURL((u) => u.pathname.startsWith("/board"), {
		timeout: 30_000,
	});
	await page.goto(`${BASE_URL}/invite/${token}`);
	const join = page.getByRole("button", { name: "Join Workspace" });
	await join.waitFor();

	const del = await owner.ctx.request.delete(
		`${BASE_URL}/api/workspaces/${workspaceId}/invite-link`,
		{ headers: await csrf(owner.ctx) },
	);
	assert.equal(del.status(), 204);

	await join.click();
	await page
		.getByRole("heading", { name: /no longer valid/i })
		.waitFor({ timeout: 10_000 });
	assert.equal(
		await page.getByRole("button", { name: "Join Workspace" }).count(),
		0,
	);
	assert.equal(await isMember(ctx, workspaceId), false);
	await ctx.close();
});
