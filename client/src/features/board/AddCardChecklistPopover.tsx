import { X } from "lucide-react";
import {
	type KeyboardEvent,
	type RefObject,
	useEffect,
	useId,
	useRef,
} from "react";
import {
	type AddCardDetailCloseReason,
	AddCardDetailPopoverShell,
} from "./AddCardDetailPopoverShell";
import {
	CHECKLIST_ITEM_TITLE_MAX,
	CREATE_CHECKLIST_MAX_ITEMS,
} from "./addCardDetailLimits";

interface Props {
	open: boolean;
	anchorRef: RefObject<HTMLElement>;
	items: string[];
	draft: string;
	onDraftChange: (value: string) => void;
	onAdd: (title: string) => void;
	onRemove: (index: number) => void;
	onClose: (reason: AddCardDetailCloseReason) => void;
}

export function AddCardChecklistPopover({
	open,
	anchorRef,
	items,
	draft,
	onDraftChange,
	onAdd,
	onRemove,
	onClose,
}: Props) {
	const inputRef = useRef<HTMLInputElement>(null);
	const composingRef = useRef(false);
	const capNoteId = useId();
	const atCap = items.length >= CREATE_CHECKLIST_MAX_ITEMS;

	useEffect(() => {
		if (!open) return;
		composingRef.current = false;
		const frame = requestAnimationFrame(() => inputRef.current?.focus());
		return () => cancelAnimationFrame(frame);
	}, [open]);

	const commitDraft = () => {
		const title = draft.trim();
		if (atCap || title === "") return false;
		onAdd(title);
		onDraftChange("");
		return true;
	};

	const closeWithDraft = (reason: AddCardDetailCloseReason) => {
		if (!commitDraft()) onDraftChange("");
		onClose(reason);
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key !== "Enter") return;
		// Safari ends a composition with keyCode 229 and isComposing false.
		if (
			composingRef.current ||
			event.nativeEvent.isComposing ||
			event.nativeEvent.keyCode === 229
		) {
			event.stopPropagation();
			return;
		}
		if (event.metaKey || event.ctrlKey) return;
		event.preventDefault();
		commitDraft();
	};

	return (
		<AddCardDetailPopoverShell
			open={open}
			anchorRef={anchorRef}
			title="Checklist"
			fallbackHeight={260}
			onClose={closeWithDraft}
		>
			{items.length > 0 ? (
				<ul
					aria-label="Checklist items"
					className="mb-2 max-h-48 space-y-0.5 overflow-y-auto"
				>
					{items.map((item, index) => (
						<li
							key={index}
							className="group flex items-center gap-2 rounded-md px-1 py-1 text-neutral-900 text-sm hover:bg-neutral-100"
						>
							<span
								aria-hidden
								className="size-3.5 shrink-0 rounded border border-neutral-400"
							/>
							<span className="min-w-0 flex-1 truncate">{item}</span>
							<button
								type="button"
								aria-label={`Remove checklist item: ${item}`}
								onClick={() => {
									onRemove(index);
									inputRef.current?.focus();
								}}
								className="shrink-0 rounded p-0.5 text-neutral-500 opacity-60 hover:bg-neutral-200 hover:text-neutral-700 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-primary-600"
							>
								<X size={13} aria-hidden />
							</button>
						</li>
					))}
				</ul>
			) : null}
			<input
				ref={inputRef}
				type="text"
				value={draft}
				onChange={(event) => onDraftChange(event.target.value)}
				onKeyDown={handleKeyDown}
				onCompositionStart={() => {
					composingRef.current = true;
				}}
				onCompositionEnd={() => {
					composingRef.current = false;
				}}
				readOnly={atCap}
				aria-disabled={atCap ? true : undefined}
				aria-describedby={atCap ? capNoteId : undefined}
				maxLength={CHECKLIST_ITEM_TITLE_MAX}
				aria-label="New checklist item"
				placeholder={atCap ? "" : "Add an item, press Enter"}
				className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-neutral-900 text-sm hover:border-neutral-500 focus:border-primary-600 focus:outline-none aria-disabled:bg-neutral-100 aria-disabled:text-neutral-500"
			/>
			<div className="mt-1 flex items-center justify-between px-1 text-neutral-600 text-xs">
				<span id={capNoteId} role="status">
					{atCap ? `Max ${CREATE_CHECKLIST_MAX_ITEMS} items` : ""}
				</span>
				<span aria-hidden>
					{items.length}/{CREATE_CHECKLIST_MAX_ITEMS}
				</span>
			</div>
		</AddCardDetailPopoverShell>
	);
}
