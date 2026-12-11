import { Plus, Tag } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { tagClass } from "../../shared/atomClasses";
import { labelColorClasses } from "../../shared/labelColors";
import type { TrackerVocabulary } from "../../types";
import {
	type AddCardDetailCloseReason,
	AddCardDetailPopoverShell,
} from "./AddCardDetailPopoverShell";
import { CardInlineEditFrame } from "./CardInlineEditFrame";
import { CardLabelPicker } from "./CardLabelPicker";
import { labelIdsEqual } from "./contextPanelPrimitives";
import { useQueuedSave } from "./useQueuedSave";

interface Props {
	labels: TrackerVocabulary[];
	/** Omit for a read-only chip (drag overlay, previews). */
	/** Called per toggle; resolve "saved" on success (see useQueuedSave). */
	onChange?: (labelIds: number[]) => Promise<unknown>;
}

const emptyClass =
	"inline-flex items-center gap-1 rounded-full border border-dashed border-neutral-400 px-1.5 py-0.5 text-sm font-medium text-neutral-600";

function LabelPills({ labels }: { labels: TrackerVocabulary[] }) {
	return labels.map((label) => (
		<span
			key={label.id}
			className={`${tagClass} max-w-full break-all text-[12px]! ${labelColorClasses(label.colour)}`}
		>
			{label.name}
		</span>
	));
}

/**
 * Label pills on a board card. With `onChange` the pills (or the
 * "Add label" chip) open a label picker in place.
 */
export function CardLabelsChip({ labels, onChange }: Props) {
	if (!onChange) {
		if (labels.length > 0) return <LabelPills labels={labels} />;
		return (
			<span className={emptyClass}>
				<Tag size={11} aria-hidden />
				No labels
			</span>
		);
	}
	return <InteractiveLabelsChip labels={labels} onChange={onChange} />;
}

function InteractiveLabelsChip({ labels, onChange }: Required<Props>) {
	const chipRef = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const currentKey = labels
		.map((l) => l.id)
		.sort((x, y) => x - y)
		.join(",");
	// biome-ignore lint/correctness/useExhaustiveDependencies: the sorted-id key is the identity of the label set.
	const currentIds = useMemo(() => labels.map((l) => l.id), [currentKey]);
	const queue = useQueuedSave({
		current: currentIds,
		currentKey,
		equals: labelIdsEqual,
		save: onChange,
	});

	const toggle = (labelId: number) => {
		queue.update((ids) =>
			ids.includes(labelId)
				? ids.filter((id) => id !== labelId)
				: [...ids, labelId],
		);
	};

	// Every toggle is already saved (or queued), so closing only closes.
	const handleClose = (reason: AddCardDetailCloseReason) => {
		setOpen(false);
		if (reason !== "outside") {
			requestAnimationFrame(() => chipRef.current?.focus());
		}
	};

	const accessibleName =
		labels.length === 0
			? "Labels: none"
			: `Labels: ${labels.map((l) => l.name).join(", ")}`;

	return (
		<CardInlineEditFrame className="inline-flex min-w-0 max-w-full">
			<button
				ref={chipRef}
				type="button"
				aria-label={accessibleName}
				aria-busy={queue.busy || undefined}
				aria-haspopup="dialog"
				aria-expanded={open}
				onClick={() => setOpen(true)}
				className="max-w-full min-w-0 cursor-pointer rounded-full text-left transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 aria-busy:opacity-80"
			>
				{labels.length > 0 ? (
					<span className="flex flex-wrap items-center gap-1">
						<LabelPills labels={labels} />
						<span
							className="inline-flex size-5 items-center justify-center rounded-full border border-dashed border-neutral-400 text-neutral-600"
							aria-hidden
						>
							<Plus size={11} />
						</span>
					</span>
				) : (
					<span className={emptyClass}>
						<Plus size={11} aria-hidden />
						Add label
					</span>
				)}
			</button>
			<AddCardDetailPopoverShell
				open={open}
				anchorRef={chipRef}
				title="Labels"
				fallbackHeight={380}
				ignoreAnchorPointer
				showDone={false}
				onClose={handleClose}
			>
				<CardLabelPicker
					labels={labels}
					draft={queue.selected}
					onToggle={toggle}
				/>
			</AddCardDetailPopoverShell>
		</CardInlineEditFrame>
	);
}
