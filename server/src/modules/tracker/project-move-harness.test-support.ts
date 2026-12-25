// Shared setup of the project move suites (#478), on top of the Subtask harness.
import type { Response } from "supertest";
import { expect, type Mock } from "vitest";
import {
	type createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

export const KINDS = ["board", "tracker"] as const;
export type Kind = (typeof KINDS)[number];
type Answer = Pick<Response, "status" | "body">;

export function createProjectMoveHarness(
	h: ReturnType<typeof createSubtaskHarness>,
	mockPublishEvent: Mock,
) {
	const link = (predecessor: Item, successor: Item, project = h.project) =>
		q(
			`INSERT INTO tracker_dependencies (predecessor_id, successor_id, project_id)
		 VALUES ($1, $2, $3)`,
			[predecessor.id, successor.id, project],
		);
	const links = async () =>
		(
			await q(
				`SELECT d.predecessor_id, d.successor_id FROM tracker_dependencies AS d
			 JOIN cards AS c ON c.id = d.predecessor_id
			 WHERE c.workspace_id = $1 ORDER BY 1, 2`,
				[h.fx.workspaceId],
			)
		).map((row) => [row.predecessor_id, row.successor_id]);
	const phase = async (name: string, project = h.project) =>
		(
			await q(
				`INSERT INTO tracker_phases (project_id, name, position)
			 VALUES ($1, $2, 1000) RETURNING id`,
				[project, name],
			)
		)[0].id as number;
	const sprint = async (
		name: string,
		state: "planned" | "running" = "planned",
	) =>
		(
			await q(
				`INSERT INTO tracker_sprints
				(project_id, number, name, start_date, end_date, started_at)
			 SELECT $1, count(*) + 1, $2, '2026-01-01', '2099-01-01', $3
			 FROM tracker_sprints WHERE project_id = $1 RETURNING id`,
				[h.project, name, state === "running" ? new Date() : null],
			)
		)[0].id as number;
	const stored = async (id: number) =>
		(await q("SELECT * FROM cards WHERE id = $1", [id]))[0];
	/** What belongs to the items of the workspace, outside their own rows. */
	const details = async () => {
		const rows = (table: string, order: string) =>
			q(
				`SELECT t.* FROM ${table} AS t JOIN cards AS c ON c.id = t.card_id
			 WHERE c.workspace_id = $1 ORDER BY ${order}`,
				[h.fx.workspaceId],
			);
		return {
			activity: await rows("card_events", "t.id"),
			assignees: await rows("card_assignees", "t.card_id, t.user_id"),
			attachments: await rows("attachments", "t.id"),
			checklist: await rows("card_checklist_items", "t.id"),
			comments: await rows("card_comments", "t.id"),
			estimates: await rows("card_time_estimates", "t.card_id, t.user_id"),
			labels: await rows("card_labels", "t.card_id, t.vocabulary_id"),
		};
	};
	/** Everything a refused move must keep. */
	const everything = async () => ({
		...(await h.snapshot()),
		...(await details()),
		links: await q(
			`SELECT d.* FROM tracker_dependencies AS d
		 JOIN cards AS c ON c.id = d.predecessor_id
		 WHERE c.workspace_id = $1 ORDER BY d.predecessor_id, d.successor_id`,
			[h.fx.workspaceId],
		),
		sprintLog: await q(
			`SELECT e.* FROM tracker_sprint_events AS e
		 JOIN tracker_sprints AS s ON s.id = e.sprint_id
		 JOIN tracker_projects AS p ON p.id = s.project_id
		 WHERE p.workspace_id = $1 ORDER BY e.id`,
			[h.fx.workspaceId],
		),
	});
	const set = (id: number, column: string, value: unknown) =>
		q(`UPDATE cards SET ${column} = $2 WHERE id = $1`, [id, value]);
	const putInSprint = (id: number, sprintId: number) =>
		q("UPDATE cards SET sprint_id = $2, sprint_position = 1 WHERE id = $1", [
			id,
			sprintId,
		]);

	/** A Task of the project with the route that edits its kind. */
	const task = (kind: Kind, title = "Dark mode") =>
		kind === "board" ? h.task(title) : h.unplacedTask(title);
	const patch = (kind: Kind, item: Item, body: object) =>
		h.patch(
			kind === "board" ? `/cards/${item.id}` : `/work-items/${item.key}`,
			body,
		);
	const placement = (kind: Kind) =>
		kind === "board" ? { id: h.fx.columnId, name: expect.any(String) } : null;

	/** Expects this answer, with nothing stored or published. */
	async function keeps(
		send: () => Promise<Answer>,
		status: number,
		body: object,
	) {
		const before = await everything();
		mockPublishEvent.mockClear();
		const res = await send();
		expect(res.body).toMatchObject(body);
		expect(res.status).toBe(status);
		expect(await everything()).toEqual(before);
		expect(mockPublishEvent).not.toHaveBeenCalled();
		return res;
	}
	const asks = (send: () => Promise<Answer>, move: object = {}) =>
		keeps(send, 409, { code: "project_move", move });
	/** A further member of the workspace, with the plain member role. */
	async function addMember(member: {
		id: number;
		username: string;
		displayName: string;
	}) {
		await q(
			`INSERT INTO users (id, username, display_name, password_hash)
		 VALUES ($1, $2, $3, 'hashed') ON CONFLICT (id) DO NOTHING`,
			[member.id, member.username, member.displayName],
		);
		await q(
			`INSERT INTO workspace_members (workspace_id, user_id, role)
		 VALUES ($1, $2, 'member') ON CONFLICT (workspace_id, user_id) DO NOTHING`,
			[h.fx.workspaceId, member.id],
		);
	}
	/** Runs `send` while the workspace cannot record an event of this type. */
	async function failingEvent(eventType: string, send: () => Promise<unknown>) {
		const name = `fail_${h.fx.workspaceId}`;
		await q(`CREATE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS
		$f$ BEGIN RAISE EXCEPTION 'forced'; END $f$`);
		await q(`CREATE TRIGGER ${name} BEFORE INSERT ON card_events
		FOR EACH ROW WHEN (NEW.workspace_id = ${h.fx.workspaceId}
			AND NEW.event_type = '${eventType}') EXECUTE FUNCTION ${name}()`);
		try {
			await send();
		} finally {
			await q(`DROP FUNCTION ${name} CASCADE`);
		}
	}
	/** Fills every kind of detail an item can have. */
	async function fill({ id }: Item) {
		const [ws, me] = [h.fx.workspaceId, h.fx.member.id];
		const label = (
			await q(
				`SELECT id FROM tracker_vocabularies
				 WHERE workspace_id = $1 AND kind = 'label' ORDER BY id LIMIT 1`,
				[ws],
			)
		)[0]?.id as number;
		await q(
			`UPDATE cards SET description = 'Why', start_date = '2026-01-02',
				due_date = '2026-02-03', time_source = 'assignees', priority_id = (
					SELECT id FROM tracker_vocabularies
					WHERE workspace_id = $2 AND kind = 'priority' ORDER BY id LIMIT 1)
			 WHERE id = $1`,
			[id, ws],
		);
		for (const [sql, params] of [
			[
				"INSERT INTO card_labels (card_id, vocabulary_id) VALUES ($1, $2)",
				[id, label],
			],
			[
				"INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)",
				[id, me],
			],
			[
				"INSERT INTO card_time_estimates (card_id, user_id, minutes) VALUES ($1, $2, 90)",
				[id, me],
			],
			[
				"INSERT INTO card_comments (card_id, workspace_id, author_id, body) VALUES ($1, $2, $3, 'Hi')",
				[id, ws, me],
			],
			[
				"INSERT INTO card_checklist_items (card_id, workspace_id, title, position) VALUES ($1, $2, 'Step', 1)",
				[id, ws],
			],
			[
				`INSERT INTO attachments (card_id, mime_type, thumbnail_path,
					original_path, thumbnail_size_bytes, original_size_bytes)
				 VALUES ($1, 'image/png', 't', 'o', 1, 1)`,
				[id],
			],
		] as [string, unknown[]][])
			await q(sql, params);
		return label;
	}
	/**
	 * An Epic with a Board Task (Subtask, phase, running sprint), a Task without a
	 * column (planned sprint) and a finished one; a link inside the group, one to a
	 * Task that stays, one to a deleted Task, and a deleted Task of the Epic.
	 */
	async function epicGroup() {
		const epic = await h.epic();
		const board = await h.task("Dark mode");
		const loose = await h.unplacedTask("Palette");
		const finished = await h.task("Research");
		const stays = await h.task("Launch page");
		const gone = await h.task("Old idea");
		const trashed = await h.task("Dropped");
		for (const { id } of [board, loose, finished, trashed])
			await set(id, "epic_id", epic.id);
		await h.setSlot(finished.id, "done");
		const sub = await h.subtask(board.key, "Colours");
		const design = await phase("Design");
		await set(board.id, "phase_id", design);
		const running = await sprint("Sprint 1", "running");
		await putInSprint(board.id, running);
		const planned = await sprint("Sprint 2");
		await putInSprint(loose.id, planned);
		await link(board, loose);
		await link(stays, board);
		await link(loose, gone);
		for (const { id } of [gone, trashed])
			await set(id, "deleted_at", new Date());
		return {
			epic,
			board,
			loose,
			finished,
			stays,
			gone,
			trashed,
			sub,
			design,
			running,
			planned,
		};
	}
	return {
		addMember,
		epicGroup,
		failingEvent,
		fill,
		asks,
		details,
		everything,
		keeps,
		link,
		links,
		patch,
		phase,
		placement,
		putInSprint,
		set,
		sprint,
		stored,
		task,
	};
}
