// End-to-end check of #556: on a project's page a member turns a Task into a
// Subtask and back, and a Task into an Epic and back. A preview comes first,
// and Cancel changes nothing.
//
// Needs a running Camel (client + server) with the seeded demo account able to
// sign in, as the UI screenshots workflow sets up.
// Usage: BASE_URL=http://127.0.0.1:5173 npm run test:e2e:convert

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const USERNAME = process.env.DEMO_USERNAME ?? "demo";
const PASSWORD = process.env.DEMO_PASSWORD ?? "password";
const stamp = Date.now();
const PROJECT_NAME = `E2E convert ${stamp}`;
const PARENT = `E2E parent ${stamp}`;
const CHILD = `E2E child ${stamp}`;

let browser;
let context;
let page;
let workspaceId;
let projectId;
let parent;
let child;

const wsApi = (path) => `${BASE_URL}/api/workspaces/${workspaceId}${path}`;
const ignore = () => undefined;

async function csrfHeaders() {
	const cookies = await context.cookies(BASE_URL);
	const token = cookies.find((cookie) => cookie.name === "csrf_token")?.value;
	return token ? { "X-CSRF-Token": decodeURIComponent(token) } : {};
}

async function create(path, data) {
	const res = await page.request.post(wsApi(path), {
		headers: await csrfHeaders(),
		data,
	});
	assert.equal(res.status(), 201, `creating through ${path} should succeed`);
	return res.json();
}

async function stored(key) {
	const res = await page.request.get(wsApi(`/work-items/${key}`));
	return { status: res.status(), item: await res.json() };
}

const dialog = (name) => page.getByRole("dialog", { name, exact: true });

/** Opens the List and the Convert dialog of one Task. */
async function openConvert(key) {
	await page.goto(`${BASE_URL}/projects/${projectId}?view=list`);
	await page
		.getByRole("button", { name: `More properties for ${key}` })
		.click();
	await page.getByRole("button", { name: `Convert ${key}` }).click();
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
	const saved = await page.evaluate(() =>
		localStorage.getItem("activeWorkspaceId"),
	);
	if (saved && /^\d+$/.test(saved)) workspaceId = Number(saved);
	else {
		const res = await page.request.get(`${BASE_URL}/api/workspaces`);
		workspaceId = (await res.json()).workspaces[0].id;
	}
	projectId = (await create("/tracker/projects", { name: PROJECT_NAME })).id;
	parent = await create("/work-items", { title: PARENT, projectId });
	child = await create("/work-items", { title: CHILD, projectId });
});

after(async () => {
	// Cleanup is best effort: a leftover test card or project is harmless.
	for (const item of [child, parent]) {
		if (!item) continue;
		await page.request
			.delete(wsApi(`/cards/${item.id}`), { headers: await csrfHeaders() })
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

test("a Task becomes a Subtask after a preview, and Cancel changes nothing", async () => {
	const review = async () => {
		await openConvert(child.key);
		const choose = dialog(`Convert ${child.key}`);
		await choose
			.getByRole("combobox", { name: "Parent Task" })
			.selectOption({ label: `${parent.key} ${PARENT}` });
		await choose.getByRole("button", { name: "Review changes" }).click();
		const preview = dialog(`Convert ${child.key} to a Subtask?`);
		await preview.getByText(`Parent: ${parent.key} ${PARENT}`).waitFor();
		return preview;
	};

	const first = await review();
	await first.getByRole("button", { name: "Cancel" }).click();
	await first.waitFor({ state: "detached" });
	assert.equal((await stored(child.key)).item.parent, null);

	const second = await review();
	await second.getByRole("button", { name: "Convert", exact: true }).click();
	await page.getByText(`${child.key} was converted.`).waitFor();
	assert.equal((await stored(child.key)).item.parent?.key, parent.key);

	// Back to a Task, from the Subtasks below its parent.
	await page.goto(`${BASE_URL}/projects/${projectId}?view=list`);
	await page
		.getByRole("button", { name: new RegExp(`Subtasks of ${parent.key}`) })
		.click();
	await page.getByRole("button", { name: `Convert ${child.key}` }).click();
	await dialog(`Convert ${child.key} to a Task?`)
		.getByRole("button", { name: "Convert", exact: true })
		.click();
	await page.getByText(`${child.key} was converted.`).waitFor();
	assert.equal((await stored(child.key)).item.parent, null);
});

test("a Task becomes an Epic and the Epic a Task again", async () => {
	await openConvert(parent.key);
	const choose = dialog(`Convert ${parent.key}`);
	await choose.getByRole("radio", { name: "An Epic" }).check();
	await choose.getByRole("button", { name: "Review changes" }).click();
	await dialog(`Convert ${parent.key} to an Epic?`)
		.getByRole("button", { name: "Convert", exact: true })
		.click();
	await page.getByText(`${parent.key} was converted.`).waitFor();
	assert.equal((await stored(parent.key)).status, 404, "an Epic is no Task");

	await page.goto(`${BASE_URL}/projects/${projectId}?view=planning`);
	await page
		.getByRole("button", { name: new RegExp(`^${parent.key} `) })
		.click();
	await page
		.getByRole("button", { name: `Open details of ${parent.key}` })
		.click();
	await page
		.getByRole("button", { name: `More actions for ${parent.key}` })
		.click();
	await page.getByRole("menuitem", { name: "Convert" }).click();
	await dialog(`Convert ${parent.key} to a Task?`)
		.getByRole("button", { name: "Convert", exact: true })
		.click();
	await page.getByText(`${parent.key} was converted.`).waitFor();
	assert.equal((await stored(parent.key)).status, 200);
});
