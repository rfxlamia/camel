import { UserPlus } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { UserAvatar } from "../../shared/UserAvatar";
import {
	type AddCardDetailCloseReason,
	AddCardDetailPopoverShell,
} from "./AddCardDetailPopoverShell";
import type { CardAssignee } from "./boardTypes";
import { CardAssigneePicker } from "./CardAssigneePicker";
import { CardInlineEditFrame } from "./CardInlineEditFrame";
import { assigneeIdsEqual } from "./contextPanelPrimitives";
import { useQueuedSave } from "./useQueuedSave";

interface Props {
	/** Marks members with no room for this card in the picker. */
	cardId?: number;
	hidden?: boolean;
	assignees: CardAssignee[];
	/** Omit for a read-only chip (drag overlay, previews). */
	/** Called per toggle; resolve "saved" on success (see useQueuedSave). */
	onChange?: (assigneeIds: number[]) => Promise<unknown>;
}

const VISIBLE_AVATARS = 3;
const unassignedClass =
	"inline-flex items-center gap-1 rounded-full border border-dashed border-neutral-400 px-1.5 py-0.5 text-sm font-medium text-neutral-600";

function AvatarStack({ assignees }: { assignees: CardAssignee[] }) {
	return (
		<span className="flex -space-x-1.5">
			{assignees.slice(0, VISIBLE_AVATARS).map((assignee) => (
				<UserAvatar
					key={assignee.id}
					userId={assignee.id}
					name={assignee.displayName}
					size={24}
					className="border-2 border-white"
					title={`Assigned to ${assignee.displayName}`}
					label={`Assigned to ${assignee.displayName}`}
				/>
			))}
			{assignees.length > VISIBLE_AVATARS && (
				<span
					className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full border-2 border-white bg-neutral-200 px-1 text-[9px] font-semibold text-neutral-700"
					title={assignees
						.slice(VISIBLE_AVATARS)
						.map((a) => a.displayName)
						.join(", ")}
				>
					+{assignees.length - VISIBLE_AVATARS}
				</span>
			)}
		</span>
	);
}

function ChipFace({ assignees }: { assignees: CardAssignee[] }) {
	if (assignees.length > 0) return <AvatarStack assignees={assignees} />;
	return (
		<span className={unassignedClass}>
			<UserPlus size={11} aria-hidden />
			Unassigned
		</span>
	);
}

/**
 * Assignee avatars on a board card. With `onChange` the stack (or the
 * "Unassigned" chip) opens a member picker in place.
 */
export function CardAssigneeChip({
	cardId,
	assignees,
	onChange,
	hidden = false,
}: Props) {
	if (hidden && !onChange) return null;
	if (!onChange) return <ChipFace assignees={assignees} />;
	return (
		<InteractiveAssigneeChip
			cardId={cardId}
			hidden={hidden}
			assignees={assignees}
			onChange={onChange}
		/>
	);
}

function InteractiveAssigneeChip({
	cardId,
	assignees,
	onChange,
	hidden,
}: Required<Omit<Props, "cardId">> & Pick<Props, "cardId">) {
	const chipRef = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const currentKey = assignees
		.map((a) => a.id)
		.sort((x, y) => x - y)
		.join(",");
	// biome-ignore lint/correctness/useExhaustiveDependencies: the sorted-id key is the identity of the assignee set.
	const currentIds = useMemo(() => assignees.map((a) => a.id), [currentKey]);
	const queue = useQueuedSave({
		current: currentIds,
		currentKey,
		equals: assigneeIdsEqual,
		save: onChange,
	});

	const focusChip = () => {
		requestAnimationFrame(() => chipRef.current?.focus());
	};

	const toggle = (userId: number) => {
		queue.update((ids) =>
			ids.includes(userId)
				? ids.filter((id) => id !== userId)
				: [...ids, userId],
		);
	};

	// Every toggle is already saved (or queued), so closing only closes.
	const handleClose = (reason: AddCardDetailCloseReason) => {
		setOpen(false);
		if (reason !== "outside") focusChip();
	};

	// Keep the save queue mounted while removing the trigger and its portal.
	if (hidden) {
		if (open) setOpen(false);
		return null;
	}
	const accessibleName =
		assignees.length === 0
			? "Assignees: none"
			: `Assignees: ${assignees.map((a) => a.displayName).join(", ")}`;

	return (
		<CardInlineEditFrame>
			<button
				ref={chipRef}
				type="button"
				aria-label={accessibleName}
				aria-busy={queue.busy || undefined}
				aria-haspopup="dialog"
				aria-expanded={open}
				onClick={() => (open ? handleClose("done") : setOpen(true))}
				className="cursor-pointer rounded-full transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 aria-busy:opacity-80"
			>
				<ChipFace assignees={assignees} />
			</button>
			<AddCardDetailPopoverShell
				open={open}
				anchorRef={chipRef}
				title="Assignees"
				fallbackHeight={380}
				ignoreAnchorPointer
				showDone={false}
				onClose={handleClose}
			>
				<CardAssigneePicker
					cardId={cardId}
					assignees={assignees}
					draft={queue.selected}
					onToggle={toggle}
				/>
			</AddCardDetailPopoverShell>
		</CardInlineEditFrame>
	);
}
