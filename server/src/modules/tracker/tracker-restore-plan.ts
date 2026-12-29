// #557: what a restore brings back of each card, decided before any write.
import type { DBTransaction } from "../../db/kysely.js";
import type { ItemType, Names } from "./tracker-convert-read.js";
import { belongs, type Context, refused } from "./tracker-restore-belongs.js";
import { type DeadLink, deadLinks } from "./tracker-restore-links.js";
import { placeRestored, type Unplaceable } from "./tracker-restore-place.js";
import { readRestore, type Trashed } from "./tracker-restore-read.js";
export type Restored = {
	card: Trashed;
	type: ItemType;
	parentId: number | null;
	projectId: number | null;
	epicId: number | null;
	phaseId: number | null;
	statusId: number;
	columnId: number | null;
	assigneeId: number | null;
	/** Only of a project restored whole: its sprint and order there. */
	sprint?: { id: number | null; position: number };
};

/**
 * The cards of a project that comes back itself (#564): they return to where
 * they were, past WIP limits and into its sprints.
 */
export type WholeProject = { archived: boolean };

export type RestorePlan = {
	kind: "plan";
	restored: Restored[];
	/** What the member confirms: what changes and what does not come back. */
	changes: string[];
	losses: string[];
	/** Shown, but no reason to ask. */
	notes: string[];
	unlink: DeadLink[];
};

export type PlanOutcome = RestorePlan | Unplaceable;

const ORDER = { epic: 0, task: 1, subtask: 2 };

/** `cards` are locked, deleted and restored together. */
export async function planRestore(
	trx: DBTransaction,
	workspaceId: number,
	names: Names,
	cards: Trashed[],
	whole?: WholeProject,
): Promise<PlanOutcome> {
	const plan: RestorePlan = {
		kind: "plan",
		restored: [],
		changes: [],
		losses: [],
		notes: [],
		unlink: [],
	};
	const line = (card: Trashed, text: string) =>
		cards.length > 1 ? `${names.key(card)} ${text}` : text;
	const done = new Map<number, Restored>();
	const data = await readRestore(trx, workspaceId, cards, !!whole);
	const context: Context = { data, trx, workspaceId, names, done, plan, line };
	const added = new Map<number, number>();
	// Old positions, so that cards moved to one column keep their order.
	const ordered = [...cards].sort(
		(a, b) =>
			ORDER[a.item_type] - ORDER[b.item_type] ||
			a.position - b.position ||
			a.id - b.id,
	);
	for (const card of ordered) {
		// In a group, such an Epic stays behind and the rest comes back.
		if (
			cards.length > 1 &&
			card.item_type === "epic" &&
			!(
				card.project_id !== null &&
				data.projects.get(card.project_id)?.deleted_at === null
			)
		) {
			plan.losses.push(
				`${names.key(card)} stays in Trash: its project is deleted`,
			);
			continue;
		}
		const answer = await belongs(context, card);
		if ("kind" in answer) return answer;
		const { workflowId, ...where } = answer;
		const restored: Restored = {
			card,
			...where,
			statusId: card.status_id!,
			columnId: card.column_id,
			assigneeId: null,
		};
		if (card.column_id !== null) {
			const place = await placeRestored(
				trx,
				workspaceId,
				{ column_id: card.column_id, status_id: card.status_id! },
				where.type,
				workflowId,
				added,
				whole,
			);
			if (place.kind !== "placed") return place;
			if (place.moved) {
				plan.changes.push(line(card, `Column: ${place.title}`));
			}
			if (place.status) {
				const [from, to] = place.status;
				plan.changes.push(line(card, `Status: ${from} to ${to}`));
			}
			restored.columnId = place.columnId;
			restored.statusId = place.statusId;
			restored.assigneeId = place.assigneeId;
		}
		if (card.left_sprint_id !== null) {
			const sprint = data.sprints.get(card.left_sprint_id);
			if (whole && sprint?.deleted_at === null) {
				restored.sprint = {
					id: card.left_sprint_id,
					position: card.left_sprint_position!,
				};
			} else if (sprint) {
				plan.losses.push(line(card, `Sprint: ${sprint.name} (not rejoined)`));
			}
		} else if (whole && card.left_sprint_position !== null) {
			restored.sprint = { id: null, position: card.left_sprint_position };
		}
		// Whoever deleted a project left an entry for each of its cards.
		if (!whole && data.missing.has(card.id)) {
			plan.notes.push(
				line(
					card,
					"Its attachments may be gone: it was deleted before Trash kept them.",
				),
			);
		}
		done.set(card.id, restored);
		plan.restored.push(restored);
	}
	if (plan.restored.length === 0) {
		return refused(
			"epic_project_deleted",
			"The project of this Epic is deleted, so it cannot be restored.",
		);
	}
	// Those of a project were in Trash before it, and change nothing now.
	const returningParents = new Set(plan.restored.map((r) => r.parentId));
	for (const { card, type } of whole ? [] : plan.restored) {
		if (type !== "task" || card.time_source !== "subtasks") continue;
		const back = returningParents.has(card.id);
		if (!back && !data.children.has(card.id)) {
			plan.losses.push(
				line(card, "Subtasks its estimate came from stay in Trash"),
			);
		}
	}
	plan.unlink = await deadLinks(
		trx,
		workspaceId,
		names,
		plan.restored
			.filter((entry) => entry.type === "task")
			.map((entry) => ({ id: entry.card.id, projectId: entry.projectId })),
	);
	plan.losses.push(...plan.unlink.map((link) => link.line));
	return plan;
}
