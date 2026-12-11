import { Flag } from "lucide-react";
import { useRef, useState } from "react";
import { tagClass } from "../../shared/atomClasses";
import { labelColorClasses } from "../../shared/labelColors";
import { useTaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import { NO_PRIORITY } from "../../shared/trackerUtils";
import type { TrackerVocabulary } from "../../types";
import {
	type AddCardDetailCloseReason,
	AddCardDetailPopoverShell,
} from "./AddCardDetailPopoverShell";
import { CardInlineEditFrame } from "./CardInlineEditFrame";
import { CardOptionList } from "./CardOptionList";
import { buildCardPriorityOptions } from "./cardPriorityOptions";

interface Props {
	priority: TrackerVocabulary | null | undefined;
	/** Omit for a read-only chip (drag overlay, previews). */
	onChange?: (priorityId: number | null) => Promise<unknown> | undefined;
}

const emptyClass =
	"inline-flex items-center gap-1 rounded-full border border-dashed border-neutral-400 px-1.5 py-0.5 text-sm font-medium text-neutral-600";

function ChipFace({ priority }: { priority: TrackerVocabulary | null }) {
	if (priority === null) {
		return (
			<span className={emptyClass}>
				<Flag size={11} aria-hidden />
				No priority
			</span>
		);
	}
	// Bars need the whole ordered catalog, which closed chips don't load, so
	// the face uses the priority's own colour instead.
	return (
		<span
			className={`${tagClass} max-w-full min-w-0 gap-1.5 ${labelColorClasses(priority.colour)}`}
			title={`Priority: ${priority.name}`}
		>
			<Flag size={12} className="shrink-0" aria-hidden />
			<span className="truncate">{priority.name}</span>
		</span>
	);
}

/**
 * Priority chip on a board card. With `onChange` it opens a single-select
 * picker; choosing an option saves at once.
 */
export function CardPriorityChip({ priority, onChange }: Props) {
	const current = priority ?? null;
	if (!onChange) return <ChipFace priority={current} />;
	return <InteractivePriorityChip priority={current} onChange={onChange} />;
}

function InteractivePriorityChip({
	priority,
	onChange,
}: {
	priority: TrackerVocabulary | null;
	onChange: NonNullable<Props["onChange"]>;
}) {
	const chipRef = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const [saving, setSaving] = useState(false);

	const focusChip = () => {
		requestAnimationFrame(() => chipRef.current?.focus());
	};

	const openPicker = () => {
		if (saving || open) return;
		setOpen(true);
	};

	const choose = async (nextId: number | null) => {
		setOpen(false);
		focusChip();
		if (nextId === (priority?.id ?? null)) return;
		setSaving(true);
		try {
			await onChange(nextId);
		} finally {
			setSaving(false);
		}
	};

	// Nothing is pending on close: picking an option already saved it.
	const handleClose = (reason: AddCardDetailCloseReason) => {
		setOpen(false);
		if (reason !== "outside") focusChip();
	};

	return (
		<CardInlineEditFrame className="inline-flex max-w-full min-w-0">
			<button
				ref={chipRef}
				type="button"
				aria-label={priority ? `Priority: ${priority.name}` : "Priority: none"}
				aria-disabled={saving || undefined}
				aria-haspopup="dialog"
				aria-expanded={open}
				onClick={openPicker}
				className="max-w-full min-w-0 cursor-pointer rounded-full transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 aria-disabled:cursor-wait aria-disabled:opacity-60"
			>
				<ChipFace priority={priority} />
			</button>
			<AddCardDetailPopoverShell
				open={open}
				anchorRef={chipRef}
				title="Priority"
				fallbackHeight={300}
				ignoreAnchorPointer
				showDone={false}
				onClose={handleClose}
			>
				<CardPriorityPicker
					current={priority}
					onPick={(id) => void choose(id)}
				/>
			</AddCardDetailPopoverShell>
		</CardInlineEditFrame>
	);
}

/** Mounted only while the popover is open, so closed chips skip the catalog. */
function CardPriorityPicker({
	current,
	onPick,
}: {
	current: TrackerVocabulary | null;
	onPick: (priorityId: number | null) => void;
}) {
	const catalogs = useTaskMetadataCatalogs();
	const entry = catalogs.priority;
	const catalog = entry.status === "ready" ? entry.items : [];
	const status =
		entry.status === "empty" && current !== null ? "ready" : entry.status;
	return (
		<CardOptionList
			status={status}
			onRetry={() => catalogs.retry("priority")}
			options={buildCardPriorityOptions(catalog, current)}
			onChoose={(id) => onPick(id === NO_PRIORITY ? null : Number(id))}
			searchLabel="Set priority"
			listLabel="Priorities"
			loadingText="Loading priorities…"
			failedText="Couldn't load priorities."
			emptyText="No priorities in this workspace yet."
		/>
	);
}
