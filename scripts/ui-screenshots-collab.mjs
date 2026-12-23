// Screenshots of the #237 collaboration features for the UI screenshots
// workflow: a card's checklist and comments, the inbox thread of a mention,
// and a project timeline with milestones.
//
// The CI database only has the seeded demo account, so this seeds through the
// real API first: the demo user makes a card with a checklist and a comment,
// a teammate (TEAMMATE_USERNAME, added to the demo workspace by the workflow
// in its throwaway database) mentions @demo, and the demo user replies. Then
// a project gets dated items and two milestones.
//
// No Playwright import here, so test:guards can load collabDates without a
// browser; the caller passes the browser in.

const DAY_MS = 86_400_000;
const pad = (n) => String(n).padStart(2, "0");
const toUtc = (date) => Date.parse(`${date}T00:00:00Z`);
const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10);
const addDays = (date, n) => fromUtc(toUtc(date) + n * DAY_MS);

/** Today in the browser's local time zone, as the timeline computes it. */
export function localToday(now = new Date()) {
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Item spans and milestone dates inside the timeline's default window: two
 * weeks from the Monday of `today` (TrackerTimelinePanel).
 */
export function collabDates(today) {
	const weekday = new Date(toUtc(today)).getUTCDay();
	const monday = addDays(today, -((weekday + 6) % 7));
	const at = (n) => addDays(monday, n);
	return {
		monday,
		items: [
			{ title: "Write the welcome copy", startDate: at(0), endDate: at(3) },
			{ title: "Build the setup wizard", startDate: at(2), endDate: at(9) },
			{ title: "Usability test", startDate: at(8), endDate: at(12) },
		],
		milestones: [
			{ name: "Beta", startDate: at(4), endDate: at(4) },
			{ name: "Launch", startDate: at(10), endDate: at(12) },
		],
	};
}

async function csrfHeaders(context, baseUrl) {
	const cookies = await context.cookies(baseUrl);
	const token = cookies.find((cookie) => cookie.name === "csrf_token")?.value;
	return token ? { "X-CSRF-Token": decodeURIComponent(token) } : {};
}

/** JSON API call that throws on an unexpected status, naming the step. */
export function apiFor(page, baseUrl, workspaceId) {
	return async (
		method,
		path,
		data,
		expected = method === "post" ? 201 : 200,
	) => {
		const res = await page.request[method](
			`${baseUrl}/api/workspaces/${workspaceId}${path}`,
			{ headers: await csrfHeaders(page.context(), baseUrl), data },
		);
		if (res.status() !== expected) {
			throw new Error(
				`${method.toUpperCase()} ${path} answered ${res.status()}`,
			);
		}
		return res.status() === 204 ? null : res.json();
	};
}

async function signIn(page, baseUrl, username, password) {
	await page.goto(`${baseUrl}/login`);
	await page.getByPlaceholder("Username").fill(username);
	await page.getByPlaceholder("Password").fill(password);
	await page.getByRole("button", { name: "Sign in", exact: true }).click();
	await page.waitForURL((url) => url.pathname.startsWith("/board"), {
		timeout: 30_000,
	});
}

const CARD_TITLE = "Launch the onboarding revamp";

async function seedCard({ browser, page, baseUrl, workspaceId, teammate }) {
	const api = apiFor(page, baseUrl, workspaceId);
	const board = await api("get", "/board");
	const columnId = board.columns[0]?.id;
	if (!Number.isInteger(columnId)) throw new Error("the board has no column");
	const card = await api("post", "/cards", { columnId, title: CARD_TITLE });
	const path = `/cards/${card.id}`;
	const steps = ["Draft the welcome copy", "Review with design", "Ship it"];
	// Checklist writes carry the card version and answer the bumped one.
	let version = card.version;
	const first = await api("post", `${path}/checklist`, {
		title: steps[0],
		version,
	});
	version = first.cardVersion;
	for (const title of steps.slice(1)) {
		({ cardVersion: version } = await api("post", `${path}/checklist`, {
			title,
			version,
		}));
	}
	await api("patch", `${path}/checklist/${first.id}`, { done: true, version });
	await api("post", `${path}/comments`, {
		body: "First pass of the welcome copy is in the doc.",
	});

	const context = await browser.newContext();
	try {
		const other = await context.newPage();
		await signIn(other, baseUrl, teammate.username, teammate.password);
		await apiFor(other, baseUrl, workspaceId)("post", `${path}/comments`, {
			body: "@demo could you check the tone before Friday?",
		});
	} finally {
		await context.close();
	}
	await api("post", `${path}/comments`, {
		body: "On it, I'll send notes tomorrow.",
	});
}

async function seedTimeline({ page, baseUrl, workspaceId }) {
	const api = apiFor(page, baseUrl, workspaceId);
	const project = await api("post", "/tracker/projects", {
		name: "Onboarding revamp",
	});
	const { items, milestones } = collabDates(localToday());
	for (const item of items) {
		await api("post", "/tracker/items", { ...item, projectId: project.id });
	}
	for (const milestone of milestones) {
		await api("post", `/tracker/projects/${project.id}/milestones`, milestone);
	}
	return project.id;
}

/**
 * Seeds the data, then shoots the three views. A failed seeding step is
 * recorded in `errors` with the shots that depend on it, and the rest goes on.
 */
export async function shootCollaboration({
	browser,
	page,
	baseUrl,
	teammate,
	capture,
	settle,
	errors,
}) {
	const fail = (name, error) =>
		errors.push({ name, error: String(error?.message ?? error) });
	const shoot = async (name, title, run) => {
		try {
			await run();
			await capture(page, name, title);
		} catch (error) {
			fail(name, error);
		}
	};

	const saved = await page.evaluate(() =>
		localStorage.getItem("activeWorkspaceId"),
	);
	const workspaceId = Number(saved);
	if (!Number.isInteger(workspaceId) || workspaceId <= 0) {
		fail("collaboration seed", `no active workspace (${saved})`);
		return;
	}

	let cardSeeded = false;
	try {
		await seedCard({ browser, page, baseUrl, workspaceId, teammate });
		cardSeeded = true;
	} catch (error) {
		fail("card and comments seed", error);
	}
	if (cardSeeded) {
		await shoot("card-collab", "Card: checklist and comments", async () => {
			await page.goto(`${baseUrl}/board`);
			await settle(page);
			// The panel opens from the card's Open details row, which a click
			// on the card body slides out at once (#279). The hover reveal
			// waits on a one-shot pointerenter that a re-render can drop.
			const openDetails = page
				.getByRole("button", {
					name: `Open details for ${CARD_TITLE}`,
					exact: true,
				})
				.first();
			const card = page
				.locator('[aria-roledescription="sortable"]', { has: openDetails })
				.first();
			await card.waitFor();
			await card.getByText(CARD_TITLE, { exact: true }).click();
			await card
				.locator("[data-card-details-reveal][data-revealed]")
				.waitFor({ state: "attached" });
			await openDetails.click();
			const panel = page.getByRole("dialog", {
				name: `Card details: ${CARD_TITLE}`,
			});
			await panel.getByRole("region", { name: "Comments" }).waitFor();
			await settle(page);
			await panel
				.getByRole("region", { name: "Checklist" })
				.scrollIntoViewIfNeeded();
		});
		await shoot(
			"notification-thread",
			"Notifications: mention thread",
			async () => {
				await page.goto(`${baseUrl}/messages`);
				await settle(page);
				await page.getByRole("button", { name: /^Notifikasi/ }).click();
				const dialog = page.getByRole("dialog", { name: "Notifikasi" });
				await dialog.getByRole("button", { name: /menyebutmu di/ }).click();
				const thread = page
					.getByTestId("inbox-detail")
					.getByRole("region", { name: "Comments" });
				await thread.getByText("On it, I'll send notes tomorrow.").waitFor();
				await thread.scrollIntoViewIfNeeded();
			},
		);
	}

	let projectId = null;
	try {
		projectId = await seedTimeline({ page, baseUrl, workspaceId });
	} catch (error) {
		fail("timeline seed", error);
	}
	if (projectId !== null) {
		await shoot("timeline", "Tracker: timeline with milestones", async () => {
			await page.goto(`${baseUrl}/projects/${projectId}?view=timeline`);
			await page.getByRole("list", { name: "Milestones" }).waitFor();
			await settle(page);
		});
		// The project's own Board (#480), on the same page load.
		const viewport = page.viewportSize();
		const boardShot = (name, title, size) =>
			shoot(name, title, async () => {
				if (size) await page.setViewportSize(size);
				await page
					.getByRole("group", { name: "View", exact: true })
					.getByRole("button", { name: "Board", exact: true })
					.click();
				await page.locator("main section h2").first().waitFor();
				await settle(page);
			});
		await boardShot("project-board", "Project: Board");
		await boardShot("project-board-375", "Project: Board, 375px", {
			width: 375,
			height: 800,
		});
		if (viewport) await page.setViewportSize(viewport);
	}
}
