// #557: what a restore brings back of each card, decided before any write.
import type { DBTransaction } from "../../db/kysely.js";
import type { ItemType, Names } from "./tracker-convert-read.js";
import { type DeadLink, deadLinks } from "./tracker-restore-links.js";
import { placeRestored, type Unplaceable } from "./tracker-restore-place.js";
import {
	hasLiveSubtasks,
	projectIsLive,
	readCard,
	readPhase,
	sprintName,
	type Trashed,
} from "./tracker-restore-read.js";
import { filesMayBeGone, selectTrash } from "./tracker-trash-read.js";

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
};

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

type Context = {
	trx: DBTransaction;
	workspaceId: number;
	names: Names;
	done: Map<number, Restored>;
	plan: RestorePlan;
	/** Names a card in a line of the preview, when there is more than one. */
	line: (card: Trashed, text: string) => string;
};

const refused = (code: string, error: string): Unplaceable => ({
	kind: "refused",
	code,
	error,
});

/** The Epic a Task of `projectId` can stay in, else `null`. */
export async function liveEpicId(
	trx: DBTransaction,
	workspaceId: number,
	epicId: number | null,
	projectId: number | null,
	restored?: Map<number, Restored>,
): Promise<number | null> {
	if (epicId === null) return null;
	const together = restored?.get(epicId);
	if (together) return together.projectId === projectId ? epicId : null;
	const epic = await readCard(trx, workspaceId, epicId);
	const fits =
		epic?.item_type === "epic" &&
		epic.deleted_at === null &&
		epic.project_id === projectId;
	return fits ? epicId : null;
}

/** A Task that can still be restored, when `id` is one. */
export const trashedTask = (
	trx: DBTransaction,
	workspaceId: number,
	id: number | null,
) =>
	selectTrash(trx, workspaceId)
		.select(["c.key_number", "c.title"])
		.where("c.id", "=", id)
		.where("c.item_type", "=", "task")
		.executeTakeFirst();

/** A Task or an Epic, with its links checked. */
async function ownLinks(
	{ trx, workspaceId, names, done, plan, line }: Context,
	card: Trashed,
	links: {
		projectId: number | null;
		epicId: number | null;
		phaseId: number | null;
	},
) {
	const lost = (text: string) => plan.losses.push(line(card, text));
	let { projectId, epicId, phaseId } = links;
	if (projectId !== null && !(await projectIsLive(trx, projectId))) {
		lost(`Project: ${await names.project(projectId)}`);
		projectId = null;
	}
	if (phaseId !== null) {
		const phase = await readPhase(trx, phaseId, projectId);
		if (!phase.live) {
			lost(`Phase: ${phase.name}`);
			phaseId = null;
		}
	}
	const kept = await liveEpicId(trx, workspaceId, epicId, projectId, done);
	if (epicId !== null && kept === null) {
		const epic = await readCard(trx, workspaceId, epicId);
		lost(`Epic: ${epic ? names.ref(epic) : "deleted"}`);
	}
	epicId = kept;
	return { projectId, epicId, phaseId };
}

/** Where the card belongs: its type, parent, project, Epic and phase. */
async function belongs(context: Context, card: Trashed) {
	const { trx, workspaceId, names, done, plan, line } = context;
	const type = card.item_type;
	if (type === "epic") {
		if (
			card.project_id === null ||
			!(await projectIsLive(trx, card.project_id))
		) {
			return refused(
				"epic_project_deleted",
				"The project of this Epic is deleted, so it cannot be restored.",
			);
		}
		return {
			type,
			parentId: null,
			projectId: card.project_id,
			epicId: null,
			phaseId: null,
		};
	}
	if (type === "task") {
		const links = await ownLinks(context, card, {
			projectId: card.project_id,
			epicId: card.epic_id,
			phaseId: card.phase_id,
		});
		return { type, parentId: null, ...links };
	}
	const parent = await readCard(trx, workspaceId, card.parent_id);
	const live =
		parent &&
		(done.has(parent.id) || parent.deleted_at === null) &&
		parent.item_type === "task";
	if (live) {
		return {
			type,
			parentId: card.parent_id,
			projectId: null,
			epicId: null,
			phaseId: null,
		};
	}
	const waiting = await trashedTask(trx, workspaceId, card.parent_id);
	if (waiting) {
		return refused(
			"restore_task_first",
			`Restore ${names.key(waiting)} first: this Subtask is under it.`,
		);
	}
	plan.changes.push(line(card, "Comes back as a Task"));
	const links = await ownLinks(context, card, {
		projectId: parent?.project_id ?? null,
		epicId: parent?.epic_id ?? null,
		phaseId: null,
	});
	return { type: "task" as const, parentId: null, ...links };
}

const ORDER = { epic: 0, task: 1, subtask: 2 };

/** `cards` are locked, deleted and restored together. */
export async function planRestore(
	trx: DBTransaction,
	workspaceId: number,
	names: Names,
	cards: Trashed[],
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
	const context: Context = { trx, workspaceId, names, done, plan, line };
	const added = new Map<number, number>();
	const ordered = [...cards].sort(
		(a, b) => ORDER[a.item_type] - ORDER[b.item_type] || a.id - b.id,
	);
	for (const card of ordered) {
		const where = await belongs(context, card);
		if ("kind" in where) return where;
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
				added,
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
			const sprint = await sprintName(trx, card.left_sprint_id);
			if (sprint) {
				plan.losses.push(line(card, `Sprint: ${sprint} (not rejoined)`));
			}
		}
		if (await filesMayBeGone(trx, workspaceId, card)) {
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
	for (const { card, type } of plan.restored) {
		if (type !== "task" || card.time_source !== "subtasks") continue;
		const back = plan.restored.some((other) => other.parentId === card.id);
		if (!back && !(await hasLiveSubtasks(trx, card.id))) {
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
