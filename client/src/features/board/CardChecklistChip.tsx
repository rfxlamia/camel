import { ListChecks } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
	type AddCardDetailCloseReason,
	AddCardDetailPopoverShell,
} from "./AddCardDetailPopoverShell";
import {
	CardChecklistItems,
	type ChecklistSummary,
} from "./CardChecklistItems";
import { CardInlineEditFrame } from "./CardInlineEditFrame";

/** Above this many items the bar is one continuous pill, not segments. */
export const CHECKLIST_MAX_SEGMENTS = 8;

interface Props {
	cardId: number;
	/** The card's version, sent with each checklist write. */
	cardVersion: number;
	checklist: ChecklistSummary;
	/** Read-only (drag overlay, previews) when false. */
	editable?: boolean;
}

const summaryLabel = ({ done, total }: ChecklistSummary) =>
	total === 0
		? "Checklist: no items, add one"
		: `Checklist: ${done} of ${total} done`;

/** Decorative: the chip's label carries the counts. */
function ChecklistBar({ done, total }: ChecklistSummary) {
	if (total > CHECKLIST_MAX_SEGMENTS) {
		return (
			<span
				aria-hidden
				data-testid="checklist-bar"
				className="flex h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-neutral-100"
			>
				<span
					className="h-full rounded-full bg-ink"
					style={{ width: `${(done / total) * 100}%` }}
				/>
			</span>
		);
	}
	return (
		<span
			aria-hidden
			data-testid="checklist-bar"
			className="flex min-w-0 flex-1 gap-1"
		>
			{Array.from({ length: total }, (_, i) => (
				<span
					key={i}
					data-done={i < done || undefined}
					className={`h-1.5 min-w-0 flex-1 rounded-full ${
						i < done ? "bg-ink" : "bg-neutral-100"
					}`}
				/>
			))}
		</span>
	);
}

function ChecklistFace(summary: ChecklistSummary) {
	return (
		<span className="flex w-full items-center gap-2 text-sm tabular-nums text-neutral-600">
			<ListChecks size={11} aria-hidden />
			<ChecklistBar {...summary} />
			<span>
				{summary.done}/{summary.total}
			</span>
		</span>
	);
}

/**
 * Checklist progress on a board card: a segmented bar plus done/total, or
 * just the checklist icon when there are no items yet. When editable it
 * opens a popover where items can be checked off and added.
 */
export function CardChecklistChip({
	cardId,
	cardVersion,
	checklist,
	editable,
}: Props) {
	if (!editable) {
		return (
			<span
				role="img"
				aria-label={summaryLabel(checklist)}
				className="order-first flex w-full basis-full"
			>
				<ChecklistFace {...checklist} />
			</span>
		);
	}
	return (
		<InteractiveChecklistChip
			cardId={cardId}
			cardVersion={cardVersion}
			checklist={checklist}
		/>
	);
}

function InteractiveChecklistChip({
	cardId,
	cardVersion,
	checklist,
}: {
	cardId: number;
	cardVersion: number;
	checklist: ChecklistSummary;
}) {
	const chipRef = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	// Counts from the popover's own list, shown until the board refresh lands.
	const [local, setLocal] = useState<ChecklistSummary | null>(null);
	const summaryKey = `${checklist.done}/${checklist.total}`;

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new saved summary replaces the local one.
	useEffect(() => {
		setLocal(null);
	}, [summaryKey]);

	const shown = local ?? checklist;

	const handleClose = (reason: AddCardDetailCloseReason) => {
		setOpen(false);
		if (reason !== "outside") {
			requestAnimationFrame(() => chipRef.current?.focus());
		}
	};

	return (
		<CardInlineEditFrame
			className={
				shown.total === 0
					? "order-last inline-flex"
					: "order-first flex w-full min-w-0 basis-full"
			}
		>
			<button
				ref={chipRef}
				type="button"
				aria-label={summaryLabel(shown)}
				aria-haspopup="dialog"
				aria-expanded={open}
				onClick={() => setOpen(true)}
				className={`flex min-w-0 cursor-pointer items-center rounded-full px-1 py-0.5 text-neutral-600 transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 any-pointer-coarse:min-h-11 ${
					shown.total === 0 ? "" : "w-full"
				}`}
			>
				{shown.total === 0 ? (
					<ListChecks size={14} aria-hidden />
				) : (
					<ChecklistFace {...shown} />
				)}
			</button>
			<AddCardDetailPopoverShell
				open={open}
				anchorRef={chipRef}
				title="Checklist"
				fallbackHeight={320}
				ignoreAnchorPointer
				showDone={false}
				onClose={handleClose}
			>
				<CardChecklistItems
					cardId={cardId}
					cardVersion={cardVersion}
					summaryKey={summaryKey}
					onSummary={(next) =>
						setLocal(
							next.done === checklist.done && next.total === checklist.total
								? null
								: next,
						)
					}
				/>
			</AddCardDetailPopoverShell>
		</CardInlineEditFrame>
	);
}
