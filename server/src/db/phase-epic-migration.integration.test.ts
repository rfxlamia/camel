// Requires a running PostgreSQL. Gated behind RUN_INTEGRATION=1.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/db/phase-epic-migration.integration.test.ts
//
// #633: the standard migration turns every Phase into one Epic and relinks its
// Tasks in place. Each Phase is migrated once.
import "dotenv/config";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { applySchema } from "./migrate.js";
import { pool } from "./pool.js";
import {
	createScratchSchema,
	type ScratchSchema,
} from "./scratch-schema-test-support.js";

type Row = Record<string, any>;

let scratch: ScratchSchema;
let ws: number;
let status: Record<string, number>;
let key: number;
let notices: string[];

const q = async (text: string, values: unknown[] = []): Promise<Row[]> =>
	(await scratch.client.query(text, values)).rows;

async function insert(table: string, values: Row): Promise<number> {
	const names = Object.keys(values);
	const rows = await q(
		`INSERT INTO ${table} (${names.join(", ")})
		 VALUES (${names.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING *`,
		Object.values(values),
	);
	return rows[0]!.id;
}

const project = (name: string, extra: Row = {}) =>
	insert("tracker_projects", { workspace_id: ws, name, position: 1, ...extra });

const phase = (projectId: number, name: string, extra: Row = {}) =>
	insert("tracker_phases", {
		project_id: projectId,
		name,
		position: 1024,
		...extra,
	});

async function card(extra: Row = {}): Promise<number> {
	const [counter] = await q(
		`UPDATE workspaces SET tracker_key_counter = tracker_key_counter + 1
		 WHERE id = $1 RETURNING tracker_key_counter AS n`,
		[ws],
	);
	key = counter!.n;
	return insert("cards", {
		workspace_id: ws,
		title: `Card ${key}`,
		position: 1,
		status_id: status.backlog,
		key_number: key,
		...extra,
	});
}

const epic = (projectId: number, extra: Row = {}) =>
	card({ item_type: "epic", project_id: projectId, ...extra });

const migrate = () => applySchema(scratch.client);

/** The Epic made from a phase, with what the mapping keeps of it. */
async function epicOf(phaseId: number): Promise<Row> {
	const rows = await q(
		`SELECT e.*, e.start_date::text AS starts, e.end_date::text AS ends,
		        e.completed_on::text AS completed, m.subtitle,
		        m.source_milestone_id, st.slot
		 FROM tracker_phase_epics AS m
		 JOIN cards AS e ON e.id = m.epic_id
		 JOIN tracker_vocabularies AS st ON st.id = e.status_id
		 WHERE m.phase_id = $1`,
		[phaseId],
	);
	expect(rows).toHaveLength(1);
	return rows[0]!;
}

const epicIdOf = async (cardId: number): Promise<number | null> =>
	(await q("SELECT epic_id FROM cards WHERE id = $1", [cardId]))[0]!.epic_id;

/** Every row of the tables a migration must leave alone, but for `epic_id`. */
async function snapshot(): Promise<Row> {
	const result: Row = {
		tasks: await q(
			`SELECT to_jsonb(c) - 'epic_id' AS row FROM cards AS c
			 WHERE item_type <> 'epic' ORDER BY id`,
		),
	};
	for (const table of [
		"tracker_phases",
		"tracker_projects",
		"tracker_baselines",
		"tracker_milestones",
		"tracker_sprints",
		"card_assignees",
		"card_comments",
		"card_events",
		"attachments",
	]) {
		result[table] = await q(
			`SELECT to_jsonb(t) AS row FROM ${table} AS t ORDER BY to_jsonb(t)::text`,
		);
	}
	return result;
}

describe.skipIf(!process.env.RUN_INTEGRATION)("Phases become Epics", () => {
	const onNotice = (n: { message?: string }) => notices.push(n.message ?? "");

	beforeEach(async () => {
		notices = [];
		key = 0;
		scratch = await createScratchSchema("phase_epics");
		scratch.client.on("notice", onNotice);
		await migrate();
		const user = await insert("users", {
			username: "u",
			display_name: "U",
			password_hash: "x",
		});
		ws = await insert("workspaces", { name: "Acme Team", owner_user_id: user });
		status = {};
		const slots = [
			["backlog", "backlog"],
			["done", "completed"],
			["canceled", "canceled"],
		] as const;
		for (const [slot, category] of slots) {
			status[slot] = await insert("tracker_vocabularies", {
				workspace_id: ws,
				kind: "status",
				name: slot,
				position: 1,
				colour: "#000",
				slot,
				category,
			});
		}
		notices = [];
	});
	afterEach(async () => {
		scratch.client.off("notice", onNotice);
		await scratch.drop();
	});
	afterAll(async () => {
		await pool.end();
	});

	it("keeps every field, the order and all work of a legacy project", async () => {
		const p = await project("Legacy");
		const milestone = await insert("tracker_milestones", {
			workspace_id: ws,
			project_id: p,
			name: "M",
			start_date: "2026-01-01",
			end_date: "2026-01-31",
		});
		// Created out of order: the position decides.
		const second = await phase(p, "Build", {
			position: 2048,
			completed_on: "2026-02-20",
			completion_reason: "Shipped early",
		});
		const first = await phase(p, "Design", {
			position: 512.5,
			subtitle: "Look and feel",
			start_date: "2026-01-05",
			end_date: "2026-01-30",
			source_milestone_id: milestone,
		});
		const empty = await phase(p, "Launch", { position: 4096 });
		const user = (await q("SELECT id FROM users"))[0]!.id;
		const sprint = await insert("tracker_sprints", {
			project_id: p,
			number: 1,
			name: "S1",
		});
		const task = await card({
			project_id: p,
			phase_id: first,
			sprint_id: sprint,
			sprint_position: 1024,
		});
		const sub = await card({ item_type: "subtask", parent_id: task });
		const open = await card({ project_id: p, phase_id: second });
		const loose = await card({ project_id: p });
		await q("INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)", [
			task,
			user,
		]);
		await insert("card_comments", {
			workspace_id: ws,
			card_id: task,
			author_id: user,
			body: "hi",
		});
		await insert("card_events", {
			workspace_id: ws,
			card_id: task,
			event_type: "create",
			payload: "{}",
		});
		await insert("tracker_baselines", {
			project_id: p,
			name: "Plan",
			saved_by_name: "U",
			snapshot: JSON.stringify({
				phases: [{ id: first, name: "Design" }],
				tasks: [],
			}),
		});
		const before = await snapshot();

		await migrate();

		expect(await snapshot()).toEqual(before);
		const design = await epicOf(first);
		expect(design).toMatchObject({
			title: "Design",
			item_type: "epic",
			project_id: p,
			starts: "2026-01-05",
			ends: "2026-01-30",
			completed: null,
			slot: "backlog",
			subtitle: "Look and feel",
			source_milestone_id: milestone,
			deleted_at: null,
		});
		const build = await epicOf(second);
		expect(build).toMatchObject({
			slot: "done",
			completed: "2026-02-20",
			completion_reason: "Shipped early",
		});
		const launch = await epicOf(empty);
		expect(design.epic_position).toBeLessThan(build.epic_position);
		expect(build.epic_position).toBeLessThan(launch.epic_position);
		expect(await epicIdOf(task)).toBe(design.id);
		expect(await epicIdOf(open)).toBe(build.id);
		expect(await epicIdOf(sub)).toBeNull();
		expect(await epicIdOf(loose)).toBeNull();
		// Keys go on from the counter, which the next allocation reads.
		expect([design, build, launch].map((e) => e.key_number)).toEqual([
			key + 1,
			key + 2,
			key + 3,
		]);
		const [counter] = await q(
			"SELECT tracker_key_counter AS n FROM workspaces WHERE id = $1",
			[ws],
		);
		expect(counter!.n).toBe(key + 3);
	});

	it("keeps existing Epics and assignments, and a second run changes nothing", async () => {
		const p = await project("Mixed");
		const own = await epic(p, { epic_position: 5000 });
		const linked = await card({ project_id: p, epic_id: own });
		const ph = await phase(p, "Phase");
		const task = await card({ project_id: p, phase_id: ph });

		await migrate();
		const made = await epicOf(ph);
		expect(made.epic_position).toBeGreaterThan(5000);
		expect(await epicIdOf(linked)).toBe(own);
		expect(await epicIdOf(task)).toBe(made.id);

		const all = () =>
			q("SELECT to_jsonb(c) AS row FROM cards AS c ORDER BY id");
		const before = await all();
		await migrate();
		expect(await all()).toEqual(before);
		expect(await q("SELECT * FROM tracker_phase_epics")).toHaveLength(1);
	});

	it("does not follow later Phase changes, and migrates a later Phase", async () => {
		const p = await project("Later");
		const a = await phase(p, "A");
		const b = await phase(p, "B", { position: 2048 });
		const task = await card({ project_id: p, phase_id: a });
		await migrate();
		const first = await epicIdOf(task);

		const c = await phase(p, "C", { position: 3072 });
		await q("UPDATE cards SET phase_id = $1 WHERE id = $2", [c, task]);
		const other = await card({ project_id: p, phase_id: b });
		const fresh = await card({ project_id: p, phase_id: c });
		await migrate();

		expect(await epicIdOf(task)).toBe(first);
		expect(await epicIdOf(other)).toBeNull();
		expect(await epicIdOf(fresh)).toBe((await epicOf(c)).id);
	});

	it("names conflicting Tasks, changes nothing, and works once they are fixed", async () => {
		const p = await project("Conflict");
		const own = await epic(p);
		const ph = await phase(p, "Phase");
		const task = await card({ project_id: p, phase_id: ph, epic_id: own });
		const conflictKey = key;
		const noProject = await card({ phase_id: ph });
		const all = () =>
			q("SELECT to_jsonb(c) AS row FROM cards AS c ORDER BY id");
		const before = await all();

		const error = await migrate().then(
			() => null,
			(e: Error) => e,
		);
		expect(error?.message).toContain("phase-epics:");
		expect(error?.message).toContain(`Acme Team #${conflictKey}`);
		expect(error?.message).toContain(`Acme Team #${conflictKey + 1}`);
		expect(await all()).toEqual(before);
		expect(await q("SELECT * FROM tracker_phase_epics")).toHaveLength(0);

		await q("UPDATE cards SET epic_id = NULL WHERE id = $1", [task]);
		await q("UPDATE cards SET project_id = $1 WHERE id = $2", [p, noProject]);
		await migrate();
		const made = await epicOf(ph);
		for (const id of [task, noProject]) {
			expect(await epicIdOf(id)).toBe(made.id);
		}
	});

	it("leaves trashed Tasks with another Epic or project alone", async () => {
		const p = await project("Trash");
		const own = await epic(p);
		const ph = await phase(p, "Phase");
		const gone = { phase_id: ph, deleted_at: "2026-01-01T00:00:00Z" };
		const withEpic = await card({ ...gone, project_id: p, epic_id: own });
		const noProject = await card(gone);
		const plain = await card({ ...gone, project_id: p });
		const before = await snapshot();

		await migrate();

		expect(await snapshot()).toEqual(before);
		expect(await epicIdOf(withEpic)).toBe(own);
		expect(await epicIdOf(noProject)).toBeNull();
		expect(await epicIdOf(plain)).toBe((await epicOf(ph)).id);
		expect(notices).toContain(
			"phase-epics: created 1 Epics, linked 1 Tasks, left 2 Tasks as they were",
		);
	});

	it("moves trashed Phases and those of a trashed project to Trash", async () => {
		const at = "2026-03-01T10:00:00.000Z";
		const group = "11111111-1111-4111-8111-111111111111";
		const p = await project("Live");
		const one = await phase(p, "One", { deleted_at: at });
		const two = await phase(p, "Two", { deleted_at: at });
		const stray = await card({ project_id: p, phase_id: one });
		const trashed = await card({
			project_id: p,
			phase_id: one,
			deleted_at: at,
		});
		const deleted = await project("Gone", {
			deleted_at: at,
			delete_group: group,
		});
		const withProject = await phase(deleted, "With", { deleted_at: at });
		const earlier = await phase(deleted, "Earlier", {
			deleted_at: "2026-02-01T00:00:00Z",
		});
		const purged = await project("Deleted project", {
			deleted_at: at,
			purged_at: at,
		});
		const blank = await phase(purged, "Deleted phase", { deleted_at: at });

		await migrate();

		const [e1, e2] = [await epicOf(one), await epicOf(two)];
		expect(e1.deleted_at.toISOString()).toBe(at);
		expect(e1.delete_group).not.toBeNull();
		expect(e1.delete_group).not.toBe(e2.delete_group);
		expect(await epicIdOf(trashed)).toBe(e1.id);
		expect(await epicIdOf(stray)).toBeNull();
		expect((await epicOf(withProject)).delete_group).toBe(group);
		expect((await epicOf(earlier)).delete_group).not.toBe(group);
		expect((await epicOf(blank)).purged_at).not.toBeNull();
	});

	it("migrates an archived project and keeps its write guards", async () => {
		const p = await project("Archived");
		const ph = await phase(p, "Phase");
		const task = await card({ project_id: p, phase_id: ph });
		await q("UPDATE tracker_projects SET archived_at = now() WHERE id = $1", [
			p,
		]);

		await migrate();

		const made = await epicOf(ph);
		expect(await epicIdOf(task)).toBe(made.id);
		await expect(
			q("UPDATE cards SET title = 'x' WHERE id = $1", [task]),
		).rejects.toMatchObject({ constraint: "project_archived" });
		// The link trigger is on again as well.
		const other = await project("Other");
		await expect(
			card({ project_id: other, epic_id: made.id }),
		).rejects.toMatchObject({ constraint: "cards_epic_link" });
	});

	// A restore refuses open Subtasks below a canceled Task of a Done Epic, and
	// in Trash the Epic cannot be reopened first.
	it("does not put a canceled Task with open Subtasks in a Done Epic", async () => {
		const p = await project("Canceled");
		const ph = await phase(p, "Closed", { completed_on: "2026-02-01" });
		const canceled = { status_id: status.canceled, phase_id: ph };
		const live = await card({ ...canceled, project_id: p });
		const liveKey = key;
		const sub = await card({ item_type: "subtask", parent_id: live });
		const trashed = await card({ ...canceled, project_id: p });
		const trashedSub = await card({ item_type: "subtask", parent_id: trashed });
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [trashedSub]);
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [trashed]);

		await expect(migrate()).rejects.toThrow(
			new RegExp(`phase-epics: .*open Subtasks.*Acme Team #${liveKey}\\b`),
		);
		await q("UPDATE cards SET status_id = $1 WHERE id = $2", [
			status.done,
			sub,
		]);
		await migrate();
		expect(await epicIdOf(live)).toBe((await epicOf(ph)).id);
		expect(await epicIdOf(trashed)).toBeNull();
	});

	it("rolls back what it already wrote when a later Phase fails", async () => {
		const p = await project("Half");
		await phase(p, "Fine");
		await phase(p, "Broken", { position: 2048 });
		await q("ALTER TABLE cards ADD CHECK (title <> 'Broken')");
		await expect(migrate()).rejects.toThrow();
		expect(await q("SELECT * FROM tracker_phase_epics")).toHaveLength(0);
		expect(await q("SELECT * FROM cards")).toHaveLength(0);
	});

	it("ignores a live Task with its own Epic in a trashed Phase", async () => {
		const p = await project("Stale");
		const own = await epic(p);
		const ph = await phase(p, "Gone", { deleted_at: "2026-03-01T00:00:00Z" });
		const task = await card({ project_id: p, phase_id: ph, epic_id: own });
		await migrate();
		expect(await epicIdOf(task)).toBe(own);
	});

	it("drops the subtitle with a purged project or a converted card", async () => {
		const [from, to] = [await project("From"), await project("To")];
		const moved = await phase(from, "Moved", { subtitle: "Private" });
		const other = await phase(to, "Converted", { subtitle: "Private" });
		await migrate();
		const { id } = await epicOf(moved);
		await q("UPDATE cards SET project_id = $1 WHERE id = $2", [to, id]);
		await q(
			"UPDATE tracker_projects SET deleted_at = now(), purged_at = now() WHERE id = $1",
			[from],
		);
		expect((await epicOf(moved)).subtitle).toBe("");

		const card2 = (await epicOf(other)).id;
		await q("SELECT set_config('camel.convert_cards', $1, false)", [
			String(card2),
		]);
		await q(
			"UPDATE cards SET item_type = 'task', epic_position = NULL WHERE id = $1",
			[card2],
		);
		await q(
			"UPDATE cards SET deleted_at = now(), purged_at = now() WHERE id = $1",
			[card2],
		);
		expect((await epicOf(other)).subtitle).toBe("");
	});

	it("drops the subtitle when the Epic is purged", async () => {
		const p = await project("Purge");
		const ph = await phase(p, "Phase", { subtitle: "Private" });
		await migrate();
		const { id } = await epicOf(ph);
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [id]);
		expect((await epicOf(ph)).subtitle).toBe("Private");
		await q("UPDATE cards SET purged_at = now() WHERE id = $1", [id]);
		expect((await epicOf(ph)).subtitle).toBe("");
	});

	it("upgrades a database from before Epics", async () => {
		const p = await project("Old");
		const ph = await phase(p, "Phase");
		const task = await card({ project_id: p, phase_id: ph });
		await q("DROP TABLE tracker_phase_epics");
		await q(`ALTER TABLE cards DROP COLUMN epic_id CASCADE,
			DROP COLUMN parent_id CASCADE, DROP COLUMN item_type CASCADE,
			DROP COLUMN epic_position CASCADE, DROP COLUMN completed_on CASCADE,
			DROP COLUMN completion_reason CASCADE`);

		await migrate();

		expect(await epicIdOf(task)).toBe((await epicOf(ph)).id);
	});
});
