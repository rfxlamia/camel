import { derivePrefix, formatCardKey } from "../core/tracker-key.js";
import type { DBExecutor } from "../db/kysely.js";
import {
	type CardAttachmentResponse,
	loadCardAttachmentsForCards,
} from "../modules/board/index.js";
import {
	type CardAssignee,
	loadCardAssigneesForCards,
} from "./card-assignees.js";
import type { VocabularyRow } from "./vocabulary-response.js";
import { type PayloadRow, serializeWorkItem } from "./work-item-serializers.js";

export { computeCardUpdatedAt } from "./work-item-serializers.js";

export type CardResponseVocabulary = VocabularyRow;

export type CardResponseRow = PayloadRow & {
	column_id: number | null;
	position: number;
	started_at: Date | string | null;
	done_at: Date | string | null;
	due_date: string | null;
	start_date: string | null;
	workspace_id?: number;
	workspace_name?: string;
	project_name?: string | null;
	phase_name?: string | null;
	comment_count?: number | null;
};

export type CardResponseHydration = {
	assignees: CardAssignee[];
	labels: VocabularyRow[];
	attachments?: CardAttachmentResponse[];
};

export function buildCardResponse(
	row: CardResponseRow,
	hydration: CardResponseHydration = { assignees: [], labels: [] },
) {
	const key = formatCardKey(row.workspace_name, row.key_number);
	return {
		...serializeWorkItem(
			row,
			derivePrefix(row.workspace_name ?? ""),
			hydration.assignees,
			hydration.labels,
			key,
		),
		projectName: row.project_name ?? null,
		phaseName: row.phase_name ?? null,
		commentCount: row.comment_count ?? 0,
		...(row.workspace_id == null
			? {}
			: { attachments: hydration.attachments ?? [] }),
	};
}

export const mapCardResponse = buildCardResponse;

export async function loadCardLabelsForCards(
	dbExec: DBExecutor,
	cardIds: number[],
): Promise<Map<number, VocabularyRow[]>> {
	const labelsByCard = new Map<number, VocabularyRow[]>();
	if (cardIds.length === 0) return labelsByCard;

	const rows = await dbExec
		.selectFrom("card_labels as cl")
		.innerJoin("tracker_vocabularies as tv", "tv.id", "cl.vocabulary_id")
		.select([
			"cl.card_id",
			"tv.id",
			"tv.kind",
			"tv.name",
			"tv.position",
			"tv.colour",
		])
		.where("cl.card_id", "in", cardIds)
		.where("tv.kind", "=", "label")
		.orderBy("cl.card_id")
		.orderBy("tv.position")
		.execute();

	for (const row of rows) {
		const labels = labelsByCard.get(row.card_id) ?? [];
		labels.push({
			id: row.id,
			kind: row.kind,
			name: row.name,
			position: row.position,
			colour: row.colour,
		});
		labelsByCard.set(row.card_id, labels);
	}
	return labelsByCard;
}

export async function hydrateCardResponses(
	dbExec: DBExecutor,
	rows: CardResponseRow[],
) {
	const ids = rows.map((row) => row.id);
	const workspaceId = rows.find(
		(row) => row.workspace_id != null,
	)?.workspace_id;
	const [assigneesByCard, labelsByCard, attachmentsByCard] = await Promise.all([
		loadCardAssigneesForCards(dbExec, ids),
		loadCardLabelsForCards(dbExec, ids),
		workspaceId == null
			? Promise.resolve(new Map<number, CardAttachmentResponse[]>())
			: loadCardAttachmentsForCards(dbExec, workspaceId, ids),
	]);
	return rows.map((row) =>
		buildCardResponse(row, {
			assignees: assigneesByCard.get(row.id) ?? [],
			labels: labelsByCard.get(row.id) ?? [],
			attachments: attachmentsByCard.get(row.id) ?? [],
		}),
	);
}
