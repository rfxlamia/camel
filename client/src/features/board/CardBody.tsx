import { Check, MessageSquare } from "lucide-react";
import { isCardDone, isDueOverdue } from "../../shared/boardViewUtils";
import { CardEditingIndicator } from "../../shared/CardEditingIndicator";
import { hasSubtasks, SubtaskProgress } from "../../shared/SubtaskProgress";
import type { Card } from "../../types";
import { useCompactLevel } from "../settings";
import { CardAssigneeChip } from "./CardAssigneeChip";
import { CardChecklistChip } from "./CardChecklistChip";
import { CardCommentPreviews } from "./CardCommentPreviews";
import { CardDueDateChip } from "./CardDueDateChip";
import { CardLabelsChip } from "./CardLabelsChip";
import { CardPhaseChip } from "./CardPhaseChip";
import { CardPriorityChip } from "./CardPriorityChip";
import { CardProjectChip } from "./CardProjectChip";
import { orderCardAttachments } from "./cardAttachmentUtils";
export function CardBody({
	card,
	onDueDateChange,
	onAssigneesChange,
	onPriorityChange,
	onLabelsChange,
	onProjectChange,
	onPhaseChange,
	checklistEditable = false,
	commentsInteractive = false,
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
	/** Lets each comment open in full and be replied to. */
	commentsInteractive?: boolean;
}) {
	const { level } = useCompactLevel();
	const low = level === "Low";
	const reminders = level !== "High";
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
	const showLabels = low || labels.length > 0;
	const showChecklist = checklist.total > 0 || (low && checklistEditable);
	const showPriority = reminders || !!card.priority;
	const showProgress = hasSubtasks(card.subtasks);
	const showProject = (low && !card.parent) || !!projectName;
	const showPhase =
		!card.parent &&
		(low || !!phaseName) &&
		(card.projectId != null || (!onProjectChange && !!phaseName));
	const showDate = reminders || !!card.dueDate;
	const showAssignees = reminders || card.assignees.length > 0;
	const header = showLabels || !!card.key;
	const properties =
		showChecklist || showProgress || showPriority || showProject || showPhase;
	const footer = showDate || commentCount > 0 || showAssignees;
	return (
		<>
			<CardEditingIndicator cardId={card.id} />
			<div
				hidden={!header}
				className={header ? "mb-2 flex items-start gap-2" : undefined}
			>
				<div
					hidden={!showLabels}
					className={
						showLabels
							? "flex min-w-0 flex-1 flex-wrap items-center gap-1"
							: undefined
					}
				>
					<CardLabelsChip
						hidden={!showLabels}
						labels={labels}
						onChange={onLabelsChange}
					/>
				</div>
				{card.key && (
					<span className="ml-auto shrink-0 pt-0.5 font-mono text-[11px] leading-tight text-neutral-600 tabular-nums">
						{card.key}
					</span>
				)}
			</div>
			{card.parent && (
				<p
					className="mb-0.5 truncate text-xs text-neutral-600"
					title={`Subtask of ${card.parent.key} ${card.parent.title}`}
				>
					Subtask of{" "}
					<span className="font-mono tabular-nums">{card.parent.key}</span>
				</p>
			)}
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
			<div
				hidden={!properties}
				className={
					properties ? "mt-2 flex flex-wrap items-center gap-1.5" : undefined
				}
			>
				{/* One slot for both looks, so the chip (and an open popover)
				    survives the first item landing: a full-width bar on its own
				    line first, or just the icon after the other chips. */}
				{showChecklist && (
					<CardChecklistChip
						cardId={card.id}
						cardVersion={card.version}
						checklist={checklist}
						editable={checklistEditable}
					/>
				)}
				{showProgress && <SubtaskProgress counts={card.subtasks} />}
				{showPriority && (
					<CardPriorityChip
						priority={card.priority}
						onChange={onPriorityChange}
					/>
				)}
				{showProject && (
					<CardProjectChip
						projectId={card.projectId ?? null}
						projectName={projectName || null}
						onChange={card.parent ? undefined : onProjectChange}
					/>
				)}
				{showPhase && (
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
			<div
				hidden={!footer}
				className={
					footer ? "mt-2 flex flex-wrap items-center gap-2" : undefined
				}
			>
				{showDate && (
					<CardDueDateChip
						dueDate={card.dueDate}
						overdue={overdue}
						onChange={onDueDateChange}
					/>
				)}
				{commentCount > 0 && (
					<span
						className="inline-flex items-center gap-1 text-sm text-neutral-600"
						aria-label={`${commentCount} ${commentCount === 1 ? "comment" : "comments"}`}
					>
						<MessageSquare size={11} aria-hidden />
						{commentCount}
					</span>
				)}
				<div
					hidden={!showAssignees}
					className={showAssignees ? "ml-auto" : undefined}
				>
					<CardAssigneeChip
						cardId={card.id}
						hidden={!showAssignees}
						assignees={card.assignees}
						onChange={onAssigneesChange}
					/>
				</div>
			</div>
			<CardCommentPreviews
				cardId={card.id}
				comments={card.recentComments}
				interactive={commentsInteractive}
			/>
		</>
	);
}
