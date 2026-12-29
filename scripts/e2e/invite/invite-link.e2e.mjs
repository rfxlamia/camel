// End-to-end check of workspace invite links: the owner creates a link, a brand
// new person registers from it and is not added until they click Join Workspace,
// an existing person signs in from it, and a link revoked while the page is open
// cannot be joined. The last test removes a joined member again.
//
// The auth rate limit (100 requests per IP per 15 minutes, every /api/auth call
// including the /me on each page load) is shared by the whole e2e run, so only
// the flows under test go through the UI. Setup uses the API directly.
//
// Needs a running Camel (client + server) with the seeded demo account, and
// DATABASE_URL for that stack's OWN database: a password account can only be
// verified through an OAuth round trip, so the test marks new accounts
// verified directly, then reloads "/" the way the OAuth return does.
// Runs in its own CI step after a rate-limit reset, because the main e2e run
// already uses about 95 of the 100 auth requests per window (see the focus
// e2e, #363).
// Usage: BASE_URL=http://127.0.0.1:5173 DATABASE_URL=... npm run test:e2e:invite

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
const FOCUSER = `invfoc${stamp}`;
const LEAVER = `invlea${stamp}`;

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

async function apiLogin(ctx, username) {
	// The CSRF cookie is set on any response; login itself is CSRF-exempt.
	const res = await ctx.request.post(`${BASE_URL}/api/auth/login`, {
		data: { username, password: PASSWORD },
	});
	assert.equal(res.status(), 200, `${username} should sign in`);
}

before(async () => {
	browser = await chromium.launch();
	const ctx = await browser.newContext();
	await apiLogin(ctx, OWNER);
	const list = await (
		await ctx.request.get(`${BASE_URL}/api/workspaces`)
	).json();
	workspaceId = list.workspaces.find((w) => w.role === "owner").id;
	owner = { ctx };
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

test("an existing person signs in from the link, reopens it signed in, and a link revoked while the page is open cannot be joined", async () => {
	// Create a verified account without the UI.
	const setup = await browser.newContext();
	const reg = await setup.request.post(`${BASE_URL}/api/auth/register`, {
		data: { username: OLDTIMER, password: PASSWORD },
	});
	assert.equal(reg.status(), 201, "registering the existing person");
	await markVerified(OLDTIMER);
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

	// Signed in already: opening the link shows the invite straight away.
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

// #395: a person in a focus session in their own workspace joins from a link.
// The switch is blocked, so the page tells them they joined instead of
// dropping them on their old board. POST /focus-session needs
// FOCUS_MODE_ENABLED=true, which the UI screenshots workflow sets for the job.
test("a person in a focus session joins and is told they joined, staying on the invite page", async () => {
	const setup = await browser.newContext();
	const reg = await setup.request.post(`${BASE_URL}/api/auth/register`, {
		data: { username: FOCUSER, password: PASSWORD },
	});
	assert.equal(reg.status(), 201, "registering the focusing person");
	await markVerified(FOCUSER);
	await setup.close();

	const ctx = await browser.newContext();
	await apiLogin(ctx, FOCUSER);
	const post = async (path, data) =>
		ctx.request.post(`${BASE_URL}${path}`, {
			headers: await csrf(ctx),
			data,
		});
	const ws = await post("/api/workspaces", { name: "Focus home" });
	assert.equal(ws.status(), 201, "creating their own workspace");
	const homeId = (await ws.json()).id;
	const col = await post(`/api/workspaces/${homeId}/columns`, {
		title: "Todo",
	});
	assert.equal(col.status(), 201, "creating a column");
	const card = await post(`/api/workspaces/${homeId}/cards`, {
		columnId: (await col.json()).id,
		title: "Deep work",
	});
	assert.equal(card.status(), 201, "creating a card");
	const focus = await post(`/api/workspaces/${homeId}/focus-session`, {
		action: "focus",
		source: "board",
		taskId: (await card.json()).id,
	});
	assert.ok(focus.ok(), `starting focus (status ${focus.status()})`);

	const link = await owner.ctx.request.post(
		`${BASE_URL}/api/workspaces/${workspaceId}/invite-link`,
		{ headers: await csrf(owner.ctx) },
	);
	assert.equal(link.status(), 201);
	const freshToken = (await link.json()).link.token;

	await ctx.addInitScript((id) => {
		localStorage.setItem("activeWorkspaceId", String(id));
	}, homeId);
	const page = await ctx.newPage();
	const focusLoaded = page.waitForResponse(
		(r) =>
			r.url().includes(`/api/workspaces/${homeId}/focus-session`) &&
			r.request().method() === "GET",
		{ timeout: 30_000 },
	);
	await page.goto(`${BASE_URL}/invite/${freshToken}`);
	await focusLoaded;
	await page.getByRole("button", { name: "Join Workspace" }).click();

	await page
		.getByRole("heading", { name: /^You joined / })
		.waitFor({ timeout: 10_000 });
	assert.equal(new URL(page.url()).pathname, `/invite/${freshToken}`);
	assert.equal(await isMember(ctx, workspaceId), true, "member after Join");

	// #446: same person, but now the workspace list fails to refresh right
	// after they join, and Focus blocks the switch only on the next try.
	const membersUrl = `${BASE_URL}/api/workspaces/${workspaceId}/members`;
	const { members } = await (await owner.ctx.request.get(membersUrl)).json();
	const focuserId = members.find((m) => m.username === FOCUSER).userId;
	const removed = await owner.ctx.request.delete(`${membersUrl}/${focuserId}`, {
		headers: await csrf(owner.ctx),
	});
	assert.equal(removed.status(), 204, "removing them to join again");

	const focusReloaded = page.waitForResponse(
		(r) =>
			r.url().includes(`/api/workspaces/${homeId}/focus-session`) &&
			r.request().method() === "GET",
		{ timeout: 30_000 },
	);
	await page.goto(`${BASE_URL}/invite/${freshToken}`);
	await focusReloaded;
	const joinAgain = page.getByRole("button", { name: "Join Workspace" });
	await joinAgain.waitFor();
	// Only now: the page needs its first workspace list to load.
	const workspaceList = "**/api/workspaces";
	await page.route(workspaceList, (route) => route.abort());
	await joinAgain.click();
	const open = page.getByRole("button", { name: "Open workspace" });
	await open.waitFor({ timeout: 10_000 });
	await page.unroute(workspaceList);
	await open.click();
	await page
		.getByText("Your focus session keeps you")
		.waitFor({ timeout: 10_000 });
	await page
		.getByRole("heading", { name: /^You joined / })
		.waitFor({ timeout: 10_000 });
	assert.equal(new URL(page.url()).pathname, `/invite/${freshToken}`);
	await ctx.close();
});

// #629 and #628: an unsaved task holds the tab open, and a member removed while
// it is open is not left with the old workspace's task.
test("a reload asks about an unsaved task, and removal from the workspace closes its drawer", async () => {
	const ownerApi = async (method, path, data) => {
		const res = await owner.ctx.request.fetch(
			`${BASE_URL}/api/workspaces/${workspaceId}${path}`,
			{ method, headers: await csrf(owner.ctx), data },
		);
		assert.ok(res.ok(), `${method} ${path}: ${res.status()}`);
		return res.status() === 204 ? null : res.json();
	};
	const project = await ownerApi("POST", "/tracker/projects", {
		name: `E2E drawer ${stamp}`,
	});
	const ctx = await browser.newContext();
	let task;
	try {
		const [priority] = await ownerApi(
			"GET",
			"/tracker/vocabularies?kind=priority",
		);
		task = await ownerApi("POST", "/tracker/items", {
			title: "Open while removed",
			projectId: project.id,
			priorityId: priority.id,
		});
		const { link } = await ownerApi("POST", "/invite-link");

		const reg = await ctx.request.post(`${BASE_URL}/api/auth/register`, {
			data: { username: LEAVER, password: PASSWORD },
		});
		assert.equal(reg.status(), 201, "registering the member");
		await markVerified(LEAVER);
		await apiLogin(ctx, LEAVER);
		const joined = await ctx.request.post(
			`${BASE_URL}/api/invite-links/${link.token}/join`,
			{ headers: await csrf(ctx) },
		);
		assert.equal(joined.status(), 200, "joining the workspace");
		await ctx.addInitScript((id) => {
			localStorage.setItem("activeWorkspaceId", String(id));
		}, workspaceId);

		const page = await ctx.newPage();
		// The removal arrives on this stream.
		const live = page.waitForResponse(
			(r) => r.url().includes(`/api/workspaces/${workspaceId}/events/stream`),
			{ timeout: 30_000 },
		);
		await page.goto(`${BASE_URL}/team?task=${task.key}`);
		await live;
		const drawer = page.getByRole("dialog", { name: task.key });
		const title = drawer.getByRole("textbox", { name: "Title", exact: true });
		await title.click();
		// Real keys: a browser asks only once the page was used.
		await page.keyboard.press("End");
		await page.keyboard.type(" mine");

		const asked = [];
		page.on("dialog", (dialog) => {
			asked.push(dialog.type());
			void dialog.dismiss();
		});
		// Staying cancels the reload, which Playwright reports as an error.
		await page.reload({ timeout: 5_000 }).catch(() => undefined);
		assert.deepEqual(asked, ["beforeunload"]);
		assert.equal(await title.inputValue(), "Open while removed mine");

		const { members } = await ownerApi("GET", "/members");
		const leaver = members.find((m) => m.username === LEAVER);
		await ownerApi("DELETE", `/members/${leaver.userId}`);
		// The toast is gone after a few seconds, so it is checked first.
		await page.getByText(/^You were removed from /).waitFor();
		await drawer.waitFor({ state: "detached" });
		await page.waitForURL((u) => u.pathname === "/team" && u.search === "");
		assert.equal(
			await page
				.getByRole("dialog", { name: "Leave with unsaved changes?" })
				.count(),
			0,
			"closing asks nothing",
		);
	} finally {
		await ctx.close();
		// Best effort: a leftover test project is harmless.
		const ignore = () => undefined;
		if (task) await ownerApi("DELETE", `/cards/${task.id}`).catch(ignore);
		await ownerApi("DELETE", `/tracker/projects/${project.id}`).catch(ignore);
	}
});
