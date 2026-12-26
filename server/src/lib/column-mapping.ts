// #472 (R0, R10): where the columns of a moving group of cards go when its
// project has another workflow. Reads only; the board module moves the cards.
import { z } from "zod";
import { mapColumnSlots, type StatusSlot } from "../core/column-status-map.js";
import { formatCardKey } from "../core/tracker-key.js";
import type { DBTransaction } from "../db/kysely.js";
import { getHumanColumns } from "./effective-workflow.js";

const CHOICES_MESSAGE = "moveColumns must list { from, to } column ids";
const columnId = z
	.int({ error: CHOICES_MESSAGE })
	.positive({ error: CHOICES_MESSAGE })
	.max(2_147_483_647, { error: CHOICES_MESSAGE });
/** Body field `moveColumns`: the destination of each source column. */
export const moveColumnsField = z
	.array(
		z.strictObject(
			{ from: columnId, to: columnId },
			{ error: CHOICES_MESSAGE },
		),
		{ error: CHOICES_MESSAGE },
	)
	.optional();
export type ColumnChoices = z.output<typeof moveColumnsField>;

/** One card that a change moves to another column. */
export type MappingCard = {
	id: number;
	key: string | null;
	title: string;
	type: "task" | "subtask";
	canceled: boolean;
	to: {
		id: number;
		title: string;
		isDone: boolean;
		wipLimit: number | null;
	};
	/** Same category or canceled: status and its times stay. */
	keepStatus: boolean;
};

/** What a preview shows of the columns that need a destination. */
export type ColumnMapping = {
	destinations: {
		id: number;
		title: string;
		statusRole: string;
		isDone: boolean;
		wipLimit: number | null;
		status: string;
	}[];
	rows: {
		from: { id: number; title: string; status: string };
		cards: number;
		/** The only destination of the same category, else none. */
		suggested: number | null;
	}[];
	/** The whole moving group, so that the token changes with any of it. */
	items: { id: number; version: number }[];
};

type MovingCard = {
	id: number;
	title: string;
	key: string | null;
	type: "task" | "subtask";
	canceled: boolean;
	columnId: number;
};

export type MappingRead = {
	/** `null` when every card may stay in its column. */
	preview: ColumnMapping | null;
	/** The cards of the rows, in the order each destination is to keep. */
	cards: MovingCard[];
	/** The category of each source and destination column. */
	slots: ReadonlyMap<number, string>;
};

const NOTHING: MappingRead = { preview: null, cards: [], slots: new Map() };

/** The Tasks and their live Subtasks, locked. */
function lockGroup(trx: DBTransaction, workspaceId: number, taskIds: number[]) {
	if (taskIds.length === 0) return Promise.resolve([]);
	return trx
		.selectFrom("cards")
		.select([
			"id",
			"title",
			"key_number",
			"item_type",
			"version",
			"status_id",
			"column_id",
		])
		.where("workspace_id", "=", workspaceId)
		.where((eb) =>
			eb.or([eb("id", "in", taskIds), eb("parent_id", "in", taskIds)]),
		)
		.where("deleted_at", "is", null)
		.orderBy("position")
		.orderBy("id")
		.forNoKeyUpdate()
		.execute();
}

async function statusNames(trx: DBTransaction, workspaceId: number) {
	return trx
		.selectFrom("tracker_vocabularies")
		.select(["id", "slot", "name", "category"])
		.where("workspace_id", "=", workspaceId)
		.where("kind", "=", "status")
		.execute();
}

/**
 * The columns of the group that are not in the workflow of `toProjectId`, each
 * with the destination of the same category when exactly one has it.
 */
export async function readColumnMapping(
	trx: DBTransaction,
	input: {
		workspaceId: number;
		taskIds: number[];
		toProjectId: number | null;
	},
): Promise<MappingRead> {
	const { workspaceId, taskIds, toProjectId } = input;
	// Columns of agent boards are no workflow and are left alone.
	const group = await lockGroup(trx, workspaceId, taskIds);
	const placed = group.flatMap((card) => card.column_id ?? []);
	if (placed.length === 0) return NOTHING;
	const columns = await getHumanColumns(trx, workspaceId, toProjectId);
	const staying = new Set(columns.map((column) => column.id));
	// Also a retired column: the card cannot keep it under another project.
	const sources = await trx
		.selectFrom("columns")
		.select(["id", "title", "position", "is_done", "status_role"])
		.where("id", "in", placed)
		.where("workspace_id", "=", workspaceId)
		.where("board_id", "is", null)
		.orderBy("position")
		.orderBy("id")
		.execute();
	const leaving = sources.filter((source) => !staying.has(source.id));
	if (leaving.length === 0) return NOTHING;

	const statuses = await statusNames(trx, workspaceId);
	const workspace = await trx
		.selectFrom("workspaces")
		.select("name")
		.where("id", "=", workspaceId)
		.executeTakeFirstOrThrow();
	const slots = mapColumnSlots([...leaving, ...columns]);
	const statusName = (id: number) => {
		const slot = slots.get(id) as StatusSlot;
		return statuses.find((status) => status.slot === slot)?.name ?? slot;
	};
	const isCanceled = (statusId: number | null) => {
		const status = statuses.find((row) => row.id === statusId);
		return status?.category === "canceled" || status?.slot === "canceled";
	};
	const cards: MovingCard[] = leaving.flatMap((source) =>
		group
			.filter((card) => card.column_id === source.id)
			.map((card) => ({
				id: card.id,
				title: card.title,
				key: formatCardKey(workspace.name, card.key_number),
				type: card.item_type === "subtask" ? "subtask" : "task",
				canceled: isCanceled(card.status_id),
				columnId: source.id,
			})),
	);
	const preview: ColumnMapping = {
		destinations: columns.map((column) => ({
			id: column.id,
			title: column.title,
			statusRole: column.status_role,
			isDone: column.is_done,
			wipLimit: column.wip_limit,
			status: statusName(column.id),
		})),
		rows: leaving.map((source) => {
			const fitting = columns.filter(
				(column) => slots.get(column.id) === slots.get(source.id),
			);
			return {
				from: {
					id: source.id,
					title: source.title,
					status: statusName(source.id),
				},
				cards: cards.filter((card) => card.columnId === source.id).length,
				suggested: fitting.length === 1 ? fitting[0].id : null,
			};
		}),
		items: group
			.map(({ id, version }) => ({ id, version }))
			.sort((a, b) => a.id - b.id),
	};
	return { preview, cards, slots };
}

/** Whether a member has to look: a row is open, or a choice is not the preset. */
export function needsAnswer(
	{ preview }: MappingRead,
	choices: ColumnChoices,
): boolean {
	const rows = preview?.rows ?? [];
	return (
		rows.some((row) => row.suggested === null) ||
		(choices ?? []).some(
			(choice) =>
				rows.find((row) => row.from.id === choice.from)?.suggested !==
				choice.to,
		)
	);
}

/** Each card with its destination, from the choices and else the presets. */
export function mapCards(
	{ preview, cards, slots }: MappingRead,
	choices: ColumnChoices = [],
): { cards: MappingCard[] } | { error: string } {
	const rows = preview?.rows ?? [];
	const chosen = new Map(choices.map(({ from, to }) => [from, to]));
	if (
		chosen.size !== choices.length ||
		choices.some(({ from }) => !rows.some((row) => row.from.id === from))
	) {
		return { error: "moveColumns must name each source column once" };
	}
	const destinations = new Map<number, MappingCard["to"]>();
	for (const { from, suggested } of rows) {
		const to = chosen.get(from.id) ?? suggested;
		const column = preview?.destinations.find((other) => other.id === to);
		if (!column) {
			return { error: `Choose a column for the cards of "${from.title}"` };
		}
		const { id, title, isDone, wipLimit } = column;
		destinations.set(from.id, { id, title, isDone, wipLimit });
	}
	return {
		cards: cards.map(({ columnId, ...card }) => {
			const to = destinations.get(columnId)!;
			return {
				...card,
				to,
				keepStatus: card.canceled || slots.get(columnId) === slots.get(to.id),
			};
		}),
	};
}
