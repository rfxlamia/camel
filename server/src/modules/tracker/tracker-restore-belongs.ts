// #557: the type, parent, project, Epic and phase a restored card comes back to.
import type { DBTransaction } from "../../db/kysely.js";
import type { Names } from "./tracker-convert-read.js";
import type { Unplaceable } from "./tracker-restore-place.js";
import type { Restored, RestorePlan } from "./tracker-restore-plan.js";
import type { readRestore, Trashed } from "./tracker-restore-read.js";
import { selectTrashedProjects } from "./tracker-trash-read.js";
export type Context = {
	trx: DBTransaction;
	workspaceId: number;
	names: Names;
	data: Awaited<ReturnType<typeof readRestore>>;
	done: Map<number, Restored>;
	plan: RestorePlan;
	/** Names a card in a line of the preview, when there is more than one. */
	line: (card: Trashed, text: string) => string;
};

export const refused = (code: string, error: string): Unplaceable => ({
	kind: "refused",
	code,
	error,
});

/** The answer for what only its project brings back (#564). */
export const restoreProjectFirst = (name: string) =>
	refused("project_deleted", `Restore the project "${name}" from Trash first.`);

/** A Task or an Epic, with its links checked. */
function ownLinks(
	{ data, names, done, plan, line }: Context,
	card: Trashed,
	links: {
		projectId: number | null;
		epicId: number | null;
		phaseId: number | null;
	},
) {
	const lost = (text: string) => plan.losses.push(line(card, text));
	let { projectId, epicId, phaseId } = links;
	if (projectId !== null && data.projects.get(projectId)?.deleted_at !== null) {
		lost(`Project: ${data.projects.get(projectId)?.name ?? null}`);
		projectId = null;
	}
	if (phaseId !== null) {
		const phase = data.phases.get(phaseId);
		if (phase?.deleted_at !== null || phase.project_id !== projectId) {
			lost(`Phase: ${phase?.name ?? ""}`);
			phaseId = null;
		}
	}
	if (epicId !== null) {
		const together = done.get(epicId);
		const epic = data.epics.get(epicId);
		const fits = together
			? together.projectId === projectId
			: epic?.item_type === "epic" &&
				epic.deleted_at === null &&
				epic.project_id === projectId;
		if (!fits) {
			lost(`Epic: ${epic ? names.ref(epic) : "deleted"}`);
			epicId = null;
		}
	}
	return { projectId, epicId, phaseId };
}

/**
 * Where the card belongs: its type, parent, project, Epic and phase.
 * `workflowId` is the project whose columns it uses: a Subtask's Task's (#472).
 */
export async function belongs(context: Context, card: Trashed) {
	const { trx, workspaceId, data, names, done, plan, line } = context;
	const type = card.item_type;
	if (type === "epic") {
		if (
			card.project_id === null ||
			data.projects.get(card.project_id)?.deleted_at !== null
		) {
			const project = await selectTrashedProjects(trx, workspaceId)
				.select("p.name")
				.where("p.id", "=", card.project_id)
				.executeTakeFirst();
			if (project) return restoreProjectFirst(project.name);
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
			workflowId: card.project_id,
		};
	}
	if (type === "task") {
		const links = ownLinks(context, card, {
			projectId: card.project_id,
			epicId: card.epic_id,
			phaseId: card.phase_id,
		});
		return { type, parentId: null, ...links, workflowId: links.projectId };
	}
	const parent =
		card.parent_id === null ? undefined : data.parents.get(card.parent_id);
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
			// A Task that comes back with it may have lost its project.
			workflowId: done.has(parent.id)
				? done.get(parent.id)!.projectId
				: parent.project_id,
		};
	}
	const waiting = parent && data.waiting.get(parent.id);
	const project = parent && data.gone.get(parent.id);
	if (project) return restoreProjectFirst(project.name);
	if (waiting) {
		return refused(
			"restore_task_first",
			`Restore ${names.key(waiting)} first: this Subtask is under it.`,
		);
	}
	plan.changes.push(line(card, "Comes back as a Task"));
	const links = ownLinks(context, card, {
		projectId: parent?.project_id ?? null,
		epicId: parent?.epic_id ?? null,
		phaseId: null,
	});
	return {
		type: "task" as const,
		parentId: null,
		...links,
		workflowId: links.projectId,
	};
}
