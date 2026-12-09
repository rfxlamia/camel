import { AlignLeft, Image, Plus } from "lucide-react";
import {
	type RefObject,
	useCallback,
	useLayoutEffect,
	useMemo,
	useReducer,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { useTaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import type {
	TaskActionCommandDefinition,
	TaskFileCommandDefinition,
	TaskTitleEditorHandle,
} from "../../shared/TaskTitleEditor";
import type { BoardCreatePayload } from "../../shared/taskCreateContracts";
import { getBoardTaskFieldDefinitions } from "../../shared/taskFieldDefinitions";
import {
	createInitialTaskMetadataDraft,
	taskMetadataReducer,
} from "../../shared/taskMetadataDraft";
import type { Column } from "../../types";
import {
	AddCardDescriptionPopover,
	type AddCardDetailCloseReason,
} from "./AddCardDescriptionPopover";
import { AddCardForm } from "./AddCardForm";
import { useAddCardDetails } from "./useAddCardDetails";
import { useAddCardImageStaging } from "./useAddCardImageStaging";
import { useAddCardSubmit } from "./useAddCardSubmit";

interface Props {
	column: Column;
	onAddCard: (payload: BoardCreatePayload) => Promise<void>;
	onOpenRequested?: () => void;
	headerActions?: {
		triggerSlot: HTMLDivElement | null;
		menuRef: RefObject<HTMLButtonElement>;
	};
}

function focusTitle(shell: HTMLDivElement | null, reveal: boolean) {
	const title = shell?.querySelector("textarea");
	if (reveal) title?.scrollIntoView?.({ block: "nearest", inline: "center" });
	title?.focus({ preventScroll: reveal });
}

export default function AddCard({
	column,
	onAddCard,
	onOpenRequested,
	headerActions,
}: Props) {
	const catalogs = useTaskMetadataCatalogs();
	const fields = useMemo(
		() => getBoardTaskFieldDefinitions(catalogs),
		[catalogs],
	);
	const [open, setOpen] = useState(false);
	const [draft, dispatch] = useReducer(
		taskMetadataReducer,
		undefined,
		createInitialTaskMetadataDraft,
	);
	const {
		stagedImages,
		setStagedImages,
		stageCapMessage,
		hasUnreadyStaged,
		stageFiles,
		removeStagedImage,
		resetStagedImages,
	} = useAddCardImageStaging();
	const { details, openPopover, setOpenPopover, setDescription, resetDetails } =
		useAddCardDetails();
	const editorRef = useRef<TaskTitleEditorHandle>(null);
	const editorShellRef = useRef<HTMLDivElement>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const wasOpen = useRef(false);
	const revealOnOpen = useRef(false);
	const menuRef = headerActions?.menuRef;
	const atLimit =
		column.wipLimit !== null && column.cards.length >= column.wipLimit;

	useLayoutEffect(() => {
		if (!onOpenRequested) return;
		if (!atLimit) {
			if (open) {
				focusTitle(editorShellRef.current, true);
			} else {
				revealOnOpen.current = true;
				setOpen(true);
			}
		}
		onOpenRequested();
	}, [atLimit, onOpenRequested, open]);

	useLayoutEffect(() => {
		if (open) {
			focusTitle(editorShellRef.current, revealOnOpen.current);
			revealOnOpen.current = false;
		} else if (wasOpen.current) {
			const trigger = triggerRef.current;
			const target = trigger && !trigger.disabled ? trigger : menuRef?.current;
			target?.focus();
		}
		wasOpen.current = open;
	}, [menuRef, open]);

	const imageFileCommand = useMemo<TaskFileCommandDefinition>(
		() => ({
			kind: "file",
			id: "image",
			label: "Image",
			icon: (
				<Image size={14} className="shrink-0 text-neutral-500" aria-hidden />
			),
			accept: "image/png,image/jpeg",
			multiple: true,
			onFilesSelected: (files) => {
				void stageFiles(files);
			},
		}),
		[stageFiles],
	);

	const actionCommands = useMemo<TaskActionCommandDefinition[]>(
		() => [
			{
				kind: "action",
				id: "description",
				label: "Description",
				icon: (
					<AlignLeft
						size={14}
						className="shrink-0 text-neutral-500"
						aria-hidden
					/>
				),
				onSelect: () => setOpenPopover("description"),
			},
		],
		[setOpenPopover],
	);

	const closeDetailPopover = useCallback(
		(reason: AddCardDetailCloseReason) => {
			setOpenPopover(null);
			// An outside click already moved focus where the user wanted it.
			if (reason !== "outside") focusTitle(editorShellRef.current, false);
		},
		[setOpenPopover],
	);

	const close = useCallback(() => {
		resetStagedImages();
		resetDetails();
		setOpen(false);
	}, [resetDetails, resetStagedImages]);

	const { submitting, fieldErrors, submit } = useAddCardSubmit({
		columnId: column.id,
		draft,
		details,
		stagedImages,
		hasUnreadyStaged,
		setStagedImages,
		resetStagedImages,
		onAddCard,
		onSuccess: () => {
			dispatch({ type: "reset" });
			resetDetails();
			setOpen(false);
		},
		editorRef,
		editorShellRef,
		fields,
		open,
	});

	if (!open) {
		const trigger = (
			<button
				ref={triggerRef}
				type="button"
				aria-label="Add card"
				onClick={() => setOpen(true)}
				disabled={atLimit}
				title={atLimit ? "WIP limit reached" : "Add card"}
				className={`flex items-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed ${
					headerActions
						? "size-7 justify-center rounded-md text-neutral-700 hover:bg-neutral-200 disabled:bg-neutral-100 disabled:text-neutral-500"
						: "mt-2 w-full gap-1.5 rounded-full px-2.5 py-1.5 text-left text-sm font-medium text-primary-600 hover:bg-primary-100 hover:text-primary-700 disabled:text-neutral-500 disabled:hover:bg-transparent"
				}`}
			>
				<Plus size={15} className="shrink-0" aria-hidden />
				{!headerActions && "Add card"}
			</button>
		);
		if (!headerActions) return trigger;
		return headerActions.triggerSlot
			? createPortal(trigger, headerActions.triggerSlot)
			: null;
	}

	return (
		<>
			<AddCardForm
				submitting={submitting}
				hasUnreadyStaged={hasUnreadyStaged}
				stagedImages={stagedImages}
				stageCapMessage={stageCapMessage}
				fields={fields}
				fileCommand={imageFileCommand}
				actionCommands={actionCommands}
				details={{
					description: details.description,
					descriptionError: fieldErrors.description,
					onEditDescription: () => setOpenPopover("description"),
					onClearDescription: () => setDescription(""),
				}}
				draft={draft}
				dispatch={dispatch}
				editorRef={editorRef}
				editorShellRef={editorShellRef}
				onSubmit={() => {
					void submit();
				}}
				onCancel={close}
				onRemoveImage={removeStagedImage}
				onRetryUpload={() => {
					void submit();
				}}
			/>
			<AddCardDescriptionPopover
				open={openPopover === "description" && !submitting}
				anchorRef={editorShellRef}
				value={details.description}
				onChange={setDescription}
				onClose={closeDetailPopover}
			/>
		</>
	);
}
