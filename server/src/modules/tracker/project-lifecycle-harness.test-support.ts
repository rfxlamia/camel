// Shared setup of the suites that archive, delete, restore and purge a whole
// project (#564), on top of the Subtask and project move harnesses.
import request from "supertest";
import { expect } from "vitest";
import { insertProjectColumns } from "../../lib/project-workflow.test-support.js";
import type { createProjectMoveHarness } from "./project-move-harness.test-support.js";
import {
	type createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const PARTS = [
	["card_assignees", "t.card_id, t.user_id"],
	["card_labels", "t.card_id, t.vocabulary_id"],
	["card_comments", "t.id"],
	["card_checklist_items", "t.id"],
	["attachments", "t.id"],
	["card_time_estimates", "t.card_id, t.user_id"],
	["card_estimate_requests", "t.card_id, t.user_id"],
] as const;
const OF_PROJECT = [
	["tracker_phases", "id"],
	["tracker_sprints", "id"],
	["tracker_dependencies", "predecessor_id, successor_id"],
	["tracker_baselines", "id"],
	["tracker_project_managers", "user_id"],
	["tracker_milestones", "id"],
	["columns", "id"],
] as const;

type Row = Record<string, unknown>;
const without = (row: Row, keys: string[]) =>
	Object.fromEntries(
		Object.entries(row).filter(([key]) => !keys.includes(key)),
	);

export function createProjectLifecycleHarness(
	h: ReturnType<typeof createSubtaskHarness>,
	m: ReturnType<typeof createProjectMoveHarness>,
) {
	const setRole = (role: string, user = h.fx.member.id) =>
		q(
			"UPDATE workspace_members SET role = $3 WHERE workspace_id = $1 AND user_id = $2",
			[h.fx.workspaceId, user, role],
		);

	/**
	 * A project with one of everything: an Epic; a Board Task with a Subtask, every
	 * detail, a phase and the planned sprint; a Task without a column in the same
	 * sprint; a finished Task of a closed sprint; a link, a baseline, a manager, a
	 * milestone and settings. `own` gives it columns of its own.
	 */
	async function fullProject({ own = false } = {}) {
		const project = h.project;
		await q(
			`UPDATE tracker_projects SET description = 'Why we do it', icon = 'rocket',
				sprints_enabled = true, time_estimates_enabled = true,
				default_view = 'reports' WHERE id = $1`,
			[project],
		);
		const columns = own
			? await insertProjectColumns(h.fx.workspaceId, project, [
					{ title: "Inbox", role: "backlog" },
					{ title: "Working" },
					{ title: "Solved", isDone: true },
				])
			: [];
		const epic = await h.epic("Checkout");
		const board = await h.task("Dark mode");
		const loose = await h.unplacedTask("Palette");
		const finished = await h.task("Research");
		const design = await m.phase("Design");
		await m.fill(board);
		await m.set(board.id, "phase_id", design);
		for (const { id } of [board, loose, finished])
			await m.set(id, "epic_id", epic.id);
		const sub = await h.subtask(board.key, "Colours");
		await m.link(board, loose);

		const closed = await m.sprint("Sprint 1", "running");
		await m.putInSprint(finished.id, closed);
		const [done] = await q(
			`INSERT INTO columns (title, position, is_done, workspace_id)
			 VALUES ('Done', 9000, true, $1) RETURNING id`,
			[h.fx.workspaceId],
		);
		await m.set(finished.id, "column_id", columns[2] ?? done.id);
		await h.setSlot(finished.id, "done");
		await q(
			`UPDATE cards SET started_at = now() - interval '2 days',
				done_at = now() - interval '1 day' WHERE id = $1`,
			[finished.id],
		);
		await q(
			"UPDATE cards SET started_at = now() - interval '20 days' WHERE id = $1",
			[board.id],
		);
		await q("UPDATE tracker_sprints SET ended_at = now() WHERE id = $1", [
			closed,
		]);
		const planned = await m.sprint("Sprint 2");
		await m.putInSprint(loose.id, planned);
		await q(
			"UPDATE cards SET sprint_id = $2, sprint_position = 2 WHERE id = $1",
			[board.id, planned],
		);
		await q(
			`INSERT INTO tracker_project_managers (project_id, workspace_id, user_id)
			 VALUES ($1, $2, $3)`,
			[project, h.fx.workspaceId, h.fx.member.id],
		);
		await q(
			`INSERT INTO tracker_milestones (workspace_id, project_id, name, start_date, end_date)
			 VALUES ($1, $2, 'Beta', '2026-03-01', '2026-03-01')`,
			[h.fx.workspaceId, project],
		);
		const saved = await h.post(`/tracker/projects/${project}/baselines`, {
			name: "Plan A",
		});
		expect(saved.status).toBe(201);
		return {
			project,
			columns,
			epic,
			board,
			loose,
			finished,
			sub,
			design,
			closed,
			planned,
		};
	}

	/** Every stored row of the project, its cards and what belongs to them. */
	async function projectRows(
		project = h.project,
		/** Changed on purpose by the operation under test. */
		ignore: { project?: string[]; card?: string[] } = {},
	) {
		const [row] = await q("SELECT * FROM tracker_projects WHERE id = $1", [
			project,
		]);
		const cards = `SELECT c.id FROM cards AS c LEFT JOIN cards AS p ON p.id = c.parent_id
			WHERE COALESCE(c.project_id, p.project_id) = $1`;
		const rows: Record<string, unknown> = {
			project: without(row, [
				"archived_at",
				"version",
				"updated_at",
				...(ignore.project ?? []),
			]),
			cards: (
				await q(`SELECT * FROM cards WHERE id IN (${cards}) ORDER BY id`, [
					project,
				])
			).map((card) => without(card, ignore.card ?? [])),
			sprintLog: await q(
				`SELECT e.* FROM tracker_sprint_events AS e
				 JOIN tracker_sprints AS s ON s.id = e.sprint_id
				 WHERE s.project_id = $1 ORDER BY e.id`,
				[project],
			),
		};
		for (const [table, order] of OF_PROJECT) {
			rows[table] = await q(
				`SELECT * FROM ${table} WHERE project_id = $1 ORDER BY ${order}`,
				[project],
			);
		}
		for (const [table, order] of PARTS) {
			rows[table] = await q(
				`SELECT t.* FROM ${table} AS t WHERE t.card_id IN (${cards}) ORDER BY ${order}`,
				[project],
			);
		}
		return rows;
	}

	/** The activity stored so far; an operation may only add to it. */
	const activity = () =>
		q("SELECT * FROM card_events WHERE workspace_id = $1 ORDER BY id", [
			h.fx.workspaceId,
		]);

	const absences = (card: Pick<Item, "id">) =>
		q(
			`SELECT left_at, returned_at, project_id FROM card_flow_absences
			 WHERE card_id = $1 ORDER BY id`,
			[card.id],
		);

	const archive = (project = h.project) =>
		h.post(`/tracker/projects/${project}/archive`, {});
	const unarchive = (project = h.project) =>
		h.post(`/tracker/projects/${project}/unarchive`, {});
	async function archived(project = h.project) {
		const res = await archive(project);
		expect(res.body, JSON.stringify(res.body)).toMatchObject({ id: project });
		expect(res.status).toBe(200);
		return res.body;
	}

	/** What deleting the project says first, and the token that confirms it. */
	async function deletion(project = h.project) {
		const res = await h.get(`/tracker/projects/${project}/deletion`);
		expect(res.status, JSON.stringify(res.body)).toBe(200);
		return res.body;
	}
	const remove = (body: object, project = h.project) =>
		request(h.app)
			.delete(h.at(`/tracker/projects/${project}`))
			.send(body);
	async function removed(work: "keep" | "trash", project = h.project) {
		const { token, columns } = await deletion(project);
		const res = await remove({ work, confirm: token }, project);
		expect(res.status, JSON.stringify(res.body)).toBe(204);
		return { token, columns };
	}

	return {
		absences,
		activity,
		archive,
		archived,
		deletion,
		fullProject,
		projectRows,
		remove,
		removed,
		setRole,
		unarchive,
	};
}
