// #557: the column a restored card goes to. This is the only part of a restore
// that knows which columns a card may use.
import { sql } from "kysely";
import {
	type ColumnStatusSlot,
	firstColumnForSlot,
	mapColumnSlots,
} from "../../core/column-status-map.js";
import { checkWipLimit } from "../../core/wip.js";
import type { DBTransaction } from "../../db/kysely.js";
import { notArchivedIn } from "../../lib/archived-projects.js";
import { getHumanColumns } from "../../lib/effective-workflow.js";
import { statusIdOfSlot } from "../../lib/epic-state.js";
import { validateSignableAssignee } from "../../lib/task-create-backlog.js";
import { statusOf } from "./tracker-convert-epic.js";
import type { ItemType } from "./tracker-convert-read.js";
import type { WholeProject } from "./tracker-restore-plan.js";

export type Placed = {
	kind: "placed";
	columnId: number;
	title: string;
	moved: boolean;
	statusId: number;
	/** `[from, to]` when the status changes with the column. */
	status: [string, string] | null;
	/** The assignee of a signable column the card moves to. */
	assigneeId: number | null;
};

export type Unplaceable =
	| { kind: "refused"; code: string; error: string }
	| { kind: "invalid"; error: string };

const refused = (code: string, error: string): Unplaceable => ({
	kind: "refused",
	code,
	error,
});

function cached<K, V>(read: (key: K) => Promise<V>) {
	const values = new Map<K, Promise<V>>();
	return (key: K) => {
		let value = values.get(key);
		if (!value) {
			value = read(key);
			values.set(key, value);
		}
		return value;
	};
}
/**
 * The card's own column while it is live, part of its effective workflow (#472)
 * and fits the status, else the workflow's first live column of that status,
 * else its first Backlog column. A completed card only goes to a Done column. `added` counts the Tasks this restore already
 * puts into each column.
 */
export function createPlacement(
	trx: DBTransaction,
	workspaceId: number,
	whole?: WholeProject,
) {
	const statusFor = cached((id: number) => statusOf({ trx }, id));
	const workflows = cached((id: number | null) =>
		getHumanColumns(trx, workspaceId, id),
	);
	const added = new Map<number, number>();
	const validated = new Set<number>();
	let backlog: number | undefined;
	const lock = cached((id: number) =>
		trx
			.selectFrom("columns")
			.select([
				"id",
				"title",
				"wip_limit",
				"is_signable",
				"signable_assignee_id",
			])
			.where("id", "=", id)
			.where("retired_at", "is", null)
			.forUpdate()
			.noWait()
			.executeTakeFirst(),
	);
	const count = cached(async (id: number) => {
		const row = await trx
			.selectFrom("cards")
			.select(sql<number>`count(*)::int`.as("n"))
			.where("column_id", "=", id)
			.where("item_type", "=", "task")
			.where(notArchivedIn("cards"))
			.where("deleted_at", "is", null)
			.executeTakeFirstOrThrow();
		return row.n;
	});
	return async function placeRestored(
		card: { column_id: number; status_id: number },
		type: ItemType,
		workflowId: number | null,
	): Promise<Placed | Unplaceable> {
		const status = await statusFor(card.status_id);
		const columns = await workflows(workflowId);
		const own = columns.find((column) => column.id === card.column_id);
		// A canceled card has no column of its own status.
		const wanted = (
			status.slot === "canceled" ? "backlog" : status.slot
		) as ColumnStatusSlot;
		const fits =
			own &&
			(status.slot === "canceled"
				? whole || !own.is_done
				: mapColumnSlots([own]).get(own.id) === wanted);
		const found = fits ? own.id : firstColumnForSlot(columns, wanted);
		if (found === undefined && wanted === "done") {
			return refused(
				"no_done_column",
				"There is no Done column to restore to.",
			);
		}
		const id = found ?? firstColumnForSlot(columns, "backlog");
		if (id === undefined) {
			return refused(
				"status_column_unmappable",
				"There is no Backlog column to restore to.",
			);
		}
		const column = await lock(id);
		if (!column) {
			return refused("version_conflict", "The columns changed. Try again.");
		}
		if (type === "task" && !whole) {
			const full = !checkWipLimit({
				currentCount: (await count(id)) + (added.get(id) ?? 0),
				wipLimit: column.wip_limit,
				isSameColumn: false,
			}).allowed;
			if (full) {
				return refused(
					"wip_limit_reached",
					`${column.title} is at its WIP limit.`,
				);
			}
			added.set(id, (added.get(id) ?? 0) + 1);
		}
		const moved = id !== card.column_id;
		// Archived work gets nobody new.
		const signable = moved && !whole?.archived;
		if (signable && !validated.has(id)) {
			validated.add(id);
			const fieldErrors: Record<string, string> = {};
			await validateSignableAssignee(trx, workspaceId, column, fieldErrors);
			if (fieldErrors.columnId) {
				return { kind: "invalid", error: fieldErrors.columnId };
			}
		}
		let statusId = card.status_id;
		let change: Placed["status"] = null;
		if (found === undefined && status.slot !== "canceled") {
			statusId = backlog ??= (await statusIdOfSlot(
				trx,
				workspaceId,
				"backlog",
			))!;
			change = [status.name, (await statusFor(statusId)).name];
		}
		return {
			kind: "placed",
			columnId: id,
			title: column.title,
			moved,
			statusId,
			status: change,
			assigneeId:
				signable && column.is_signable ? column.signable_assignee_id : null,
		};
	};
}
