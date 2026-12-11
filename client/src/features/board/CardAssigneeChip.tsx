import { UserPlus } from "lucide-react";
import { useRef, useState } from "react";
import { UserAvatar } from "../../shared/UserAvatar";
import {
	type AddCardDetailCloseReason,
	AddCardDetailPopoverShell,
} from "./AddCardDetailPopoverShell";
import type { CardAssignee } from "./boardTypes";
import { CardAssigneePicker } from "./CardAssigneePicker";
import { CardInlineEditFrame } from "./CardInlineEditFrame";
import { assigneeIdsEqual } from "./contextPanelPrimitives";

interface Props {
	assignees: CardAssignee[];
	/** Omit for a read-only chip (drag overlay, previews). */
	onChange?: (assigneeIds: number[]) => Promise<unknown> | undefined;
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
export function CardAssigneeChip({ assignees, onChange }: Props) {
	if (!onChange) return <ChipFace assignees={assignees} />;
	return <InteractiveAssigneeChip assignees={assignees} onChange={onChange} />;
}

function InteractiveAssigneeChip({ assignees, onChange }: Required<Props>) {
	const chipRef = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState<number[]>([]);
	const [saving, setSaving] = useState(false);
	const currentIds = assignees.map((a) => a.id);

	const focusChip = () => {
		requestAnimationFrame(() => chipRef.current?.focus());
	};

	const openPicker = () => {
		if (saving || open) return;
		setDraft(currentIds);
		setOpen(true);
	};

	const toggle = (userId: number) => {
		setDraft((ids) =>
			ids.includes(userId)
				? ids.filter((id) => id !== userId)
				: [...ids, userId],
		);
	};

	const commit = async (returnFocus: boolean) => {
		setOpen(false);
		if (returnFocus) focusChip();
		if (assigneeIdsEqual(draft, currentIds)) return;
		setSaving(true);
		try {
			await onChange(draft);
		} finally {
			setSaving(false);
		}
	};

	const handleClose = (reason: AddCardDetailCloseReason) => {
		if (reason === "escape") {
			setOpen(false);
			focusChip();
			return;
		}
		// Done keeps focus on the chip; an outside press leaves it where the
		// user clicked.
		void commit(reason === "done");
	};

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
				aria-disabled={saving || undefined}
				aria-haspopup="dialog"
				aria-expanded={open}
				onClick={openPicker}
				className="cursor-pointer rounded-full transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 aria-disabled:cursor-wait aria-disabled:opacity-60"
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
					assignees={assignees}
					draft={draft}
					onToggle={toggle}
				/>
			</AddCardDetailPopoverShell>
		</CardInlineEditFrame>
	);
}
