import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Check, MessageSquare, PanelRightOpen } from "lucide-react";
import { memo } from "react";
import { isCardDone, isDueOverdue } from "../../shared/boardViewUtils";
import { CardEditingIndicator } from "../../shared/CardEditingIndicator";
import type { Card } from "../../types";
import type { BoardContextValue } from "./boardContextDefinition";
import { CardAssigneeChip } from "./CardAssigneeChip";
import { CardChecklistChip } from "./CardChecklistChip";
import { CardDueDateChip } from "./CardDueDateChip";
import { CardInlineEditFrame } from "./CardInlineEditFrame";
import { CardLabelsChip } from "./CardLabelsChip";
import { CardPhaseChip } from "./CardPhaseChip";
import { CardPriorityChip } from "./CardPriorityChip";
import { CardProjectChip } from "./CardProjectChip";
import { orderCardAttachments } from "./cardAttachmentUtils";

export type CardSaveHandler = BoardContextValue["saveCard"];

interface Props {
	card: Card;
	onOpen: (card: Card) => void;
	/** Enables in-place property editing; omit for a read-only card. */
	onSaveCard?: CardSaveHandler;
}

export function CardBody({
	card,
	onDueDateChange,
	onAssigneesChange,
	onPriorityChange,
	onLabelsChange,
	onProjectChange,
	onPhaseChange,
	checklistEditable = false,
	onOpenDetails,
}: {
	card: Card;
	onDueDateChange?: (dueDate: string | null) => Promise<unknown> | undefined;
	onAssigneesChange?: (assigneeIds: number[]) => Promise<unknown>;
	onPriorityChange?: (
		priorityId: number | null,
	) => Promise<unknown> | undefined;
	onLabelsChange?: (labelIds: number[]) => Promise<unknown>;
	onProjectChange?: (projectId: number | null) => Promise<unknown> | undefined;
	onPhaseChange?: (phaseId: number | null) => Promise<unknown> | undefined;
	/** Lets the checklist bar open a popover to check items off. */
	checklistEditable?: boolean;
	/** Shows the "Open details" button; omit on read-only cards. */
	onOpenDetails?: () => void;
}) {
	const done = isCardDone(card);
	const overdue = isDueOverdue(card);
	const commentCount = card.commentCount ?? 0;
	const checklist = card.checklist ?? { done: 0, total: 0 };
	const labels = card.labels ?? [];
	const projectName = card.projectName?.trim();
	const phaseName = card.phaseName?.trim();
	const attachments = orderCardAttachments(card.attachments ?? []);
	const cover = attachments[0];
	const extraCount = attachments.length - 1;
	return (
		<>
			<CardEditingIndicator cardId={card.id} />
			<div className="mb-2 flex items-start gap-2">
				<div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
					<CardLabelsChip labels={labels} onChange={onLabelsChange} />
				</div>
				{card.key && (
					<span className="shrink-0 pt-0.5 font-mono text-[11px] leading-tight text-neutral-600 tabular-nums">
						{card.key}
					</span>
				)}
				{onOpenDetails && (
					<CardInlineEditFrame className="-mt-1 -mr-1.5 inline-flex shrink-0">
						<button
							type="button"
							aria-label={`Open details for ${card.title}`}
							title="Open details"
							onClick={onOpenDetails}
							className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 any-pointer-coarse:size-11"
						>
							<PanelRightOpen size={14} aria-hidden />
						</button>
					</CardInlineEditFrame>
				)}
			</div>
			<div className="flex items-start gap-2">
				<p
					className={`min-w-0 flex-1 break-words text-md font-semibold ${
						done ? "text-neutral-600" : "text-ink"
					}`}
				>
					{card.title}
				</p>
				{done && (
					<span
						className="mt-px flex size-4 shrink-0 items-center justify-center rounded-full bg-success-100 text-success-900"
						title="Done"
						aria-label="Done"
					>
						<Check size={11} strokeWidth={3} aria-hidden />
					</span>
				)}
			</div>
			{card.description.trim() && (
				<p className="mt-1 line-clamp-3 whitespace-pre-line break-words text-sm text-neutral-600">
					{card.description}
				</p>
			)}
			<div className="mt-2 flex flex-wrap items-center gap-1.5">
				{/* One slot for both looks, so the chip (and an open popover)
				    survives the first item landing: a full-width bar on its own
				    line first, or just the icon after the other chips. */}
				{(checklist.total > 0 || checklistEditable) && (
					<CardChecklistChip
						cardId={card.id}
						checklist={checklist}
						editable={checklistEditable}
					/>
				)}
				<CardPriorityChip
					priority={card.priority}
					onChange={onPriorityChange}
				/>
				<CardProjectChip
					projectId={card.projectId ?? null}
					projectName={projectName || null}
					onChange={onProjectChange}
				/>
				{(card.projectId != null || (!onProjectChange && phaseName)) && (
					<CardPhaseChip
						projectId={card.projectId ?? 0}
						phaseId={card.phaseId ?? null}
						phaseName={phaseName || null}
						onChange={card.projectId != null ? onPhaseChange : undefined}
					/>
				)}
			</div>
			{cover && (
				<div className="relative mt-2 overflow-hidden rounded-sm border border-neutral-200 bg-neutral-100">
					<img
						key={cover.id}
						src={cover.thumbnailUrl}
						alt={`Attachment preview for ${card.title}`}
						title="Card attachment"
						className="h-24 w-full object-cover"
						onError={(event) => {
							const image = event.currentTarget;
							if (image.dataset.fallbackAttempted === "true") return;
							image.dataset.fallbackAttempted = "true";
							image.src = cover.originalUrl;
						}}
					/>
					{extraCount > 0 && (
						<span
							className="absolute top-1.5 right-1.5 rounded-full bg-neutral-900 px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums"
							aria-label={`${extraCount} more attachments`}
						>
							+{extraCount}
						</span>
					)}
				</div>
			)}
			<div className="mt-2 flex flex-wrap items-center gap-2">
				<CardDueDateChip
					dueDate={card.dueDate}
					overdue={overdue}
					onChange={onDueDateChange}
				/>
				{commentCount > 0 && (
					<span
						className="inline-flex items-center gap-1 text-sm text-neutral-600"
						aria-label={`${commentCount} ${commentCount === 1 ? "comment" : "comments"}`}
					>
						<MessageSquare size={11} aria-hidden />
						{commentCount}
					</span>
				)}
				<div className="ml-auto">
					<CardAssigneeChip
						assignees={card.assignees}
						onChange={onAssigneesChange}
					/>
				</div>
			</div>
		</>
	);
}

export default memo(CardView);

function CardView({ card, onOpen, onSaveCard }: Props) {
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({
		id: `card-${card.id}`,
		data: { type: "card", card },
	});

	return (
		<div
			ref={setNodeRef}
			style={{
				transform: CSS.Transform.toString(transform),
				transition,
			}}
			{...attributes}
			{...listeners}
			className={`group relative cursor-grab touch-none rounded-lg border border-neutral-200 bg-white py-2.5 pr-3 pl-3.5 shadow-md transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-px hover:border-neutral-300 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 active:cursor-grabbing ${
				isDragging ? "opacity-40" : ""
			}`}
		>
			<CardBody
				card={card}
				onDueDateChange={
					onSaveCard
						? (dueDate) =>
								onSaveCard(card.id, { dueDate, version: card.version })
						: undefined
				}
				onAssigneesChange={
					onSaveCard
						? (assigneeIds) =>
								onSaveCard(card.id, { assigneeIds, version: card.version })
						: undefined
				}
				onPriorityChange={
					onSaveCard
						? (priorityId) =>
								onSaveCard(card.id, { priorityId, version: card.version })
						: undefined
				}
				onLabelsChange={
					onSaveCard
						? (labelIds) =>
								onSaveCard(card.id, { labelIds, version: card.version })
						: undefined
				}
				onProjectChange={
					onSaveCard
						? (projectId) =>
								onSaveCard(card.id, {
									projectId,
									phaseId: null,
									version: card.version,
								})
						: undefined
				}
				onPhaseChange={
					onSaveCard
						? (phaseId) =>
								onSaveCard(card.id, { phaseId, version: card.version })
						: undefined
				}
				checklistEditable={Boolean(onSaveCard)}
				onOpenDetails={() => onOpen(card)}
			/>
		</div>
	);
}
