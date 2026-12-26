import { Image, Plus } from "lucide-react";
import {
	type RefObject,
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useReducer,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { useTaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import type {
	TaskFileCommandDefinition,
	TaskTitleEditorHandle,
} from "../../shared/TaskTitleEditor";
import {
	type BoardCreatePayload,
	backlogAssignmentError,
} from "../../shared/taskCreateContracts";
import { getBoardTaskFieldDefinitions } from "../../shared/taskFieldDefinitions";
import {
	createInitialTaskMetadataDraft,
	taskMetadataReducer,
} from "../../shared/taskMetadataDraft";
import type { Column } from "../../types";
import { useAssignmentMarks, withFieldMarks } from "../workload";
import { AddCardForm } from "./AddCardForm";
import { focusTitle } from "./addCardFocus";
import { BoardContext } from "./boardContextDefinition";
import { backlogError } from "./taskBacklog";
import { useAddCardDetailCommands } from "./useAddCardDetailCommands";
import { useAddCardDetails } from "./useAddCardDetails";
import { useAddCardImageStaging } from "./useAddCardImageStaging";
import { useAddCardSubmit } from "./useAddCardSubmit";
import { useEffectiveBacklog } from "./useEffectiveBacklog";

interface Props {
	backlog?: Column | null;
	column: Column;
	onAddCard: (payload: BoardCreatePayload) => Promise<void>;
	onOpenRequested?: () => void;
	headerActions?: {
		triggerSlot: HTMLDivElement | null;
		/** Takes focus when the trigger is gone or disabled. */
		menuRef: RefObject<HTMLElement | null>;
	};
}

export default function AddCard({
	column,
	backlog = column,
	onAddCard,
	onOpenRequested,
	headerActions,
}: Props) {
	const catalogs = useTaskMetadataCatalogs();
	const [open, setOpen] = useState(false);
	const [draft, dispatch] = useReducer(
		taskMetadataReducer,
		undefined,
		createInitialTaskMetadataDraft,
	);
	const assigneeMarks = useAssignmentMarks(
		{ startDate: draft.startDate, dueDate: draft.dueDate },
		open,
	);
	const fields = useMemo(
		() => withFieldMarks(getBoardTaskFieldDefinitions(catalogs), assigneeMarks),
		[catalogs, assigneeMarks],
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
	const detailState = useAddCardDetails();
	const { details, resetDetails } = detailState;
	const editorRef = useRef<TaskTitleEditorHandle>(null);
	const editorShellRef = useRef<HTMLDivElement>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const wasOpen = useRef(false);
	const revealOnOpen = useRef(false);
	const menuRef = headerActions?.menuRef;
	// Only while open: a closed composer keeps its draft, and judging that
	// project would lock the trigger that lets the member change it.
	const judged = useEffectiveBacklog({
		workspaceId: catalogs.workspaceId ?? null,
		projectId: open ? draft.projectId : null,
		owner: column.projectId ?? null,
		shown: backlog,
		own: useContext(BoardContext)?.ownWorkflowProjectIds,
		revision: column,
	});
	const reason = judged === undefined ? null : backlogError(judged);
	const atLimit = reason !== null;

	useLayoutEffect(() => {
		if (!onOpenRequested) return;
		if (open) {
			focusTitle(editorShellRef.current, true);
		} else if (!atLimit) {
			revealOnOpen.current = true;
			setOpen(true);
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

	const close = useCallback(() => {
		resetStagedImages();
		resetDetails();
		setOpen(false);
	}, [resetDetails, resetStagedImages]);

	const { submitting, fieldErrors, submit } = useAddCardSubmit({
		columnId: backlog?.id ?? column.id,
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
	const { actionCommands, chips, popovers } = useAddCardDetailCommands({
		state: detailState,
		editorShellRef,
		fieldErrors,
		popoversEnabled: !submitting,
	});

	if (!open) {
		const trigger = (
			<button
				ref={triggerRef}
				type="button"
				aria-label="Add card"
				onClick={() => setOpen(true)}
				disabled={atLimit}
				title={reason ?? "Add card to Backlog"}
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

	const assignmentError = backlogAssignmentError(fieldErrors);
	return (
		<>
			<p className="text-sm text-muted">{reason ?? "Creates in Backlog"}</p>
			{assignmentError && (
				<p role="alert" className="text-sm text-error-900">
					{assignmentError}
				</p>
			)}
			<AddCardForm
				submitting={submitting}
				hasUnreadyStaged={hasUnreadyStaged || atLimit}
				stagedImages={stagedImages}
				stageCapMessage={stageCapMessage}
				fields={fields}
				fileCommand={imageFileCommand}
				actionCommands={actionCommands}
				details={chips}
				draft={draft}
				dispatch={dispatch}
				editorRef={editorRef}
				editorShellRef={editorShellRef}
				onSubmit={() => {
					if (!atLimit) void submit();
				}}
				onCancel={close}
				onRemoveImage={removeStagedImage}
				onRetryUpload={() => {
					if (!atLimit) void submit();
				}}
			/>
			{popovers}
		</>
	);
}
