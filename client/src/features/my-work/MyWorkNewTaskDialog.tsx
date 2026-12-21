import {
	type RefObject,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { TaskMetadataCatalogProvider } from "../../shared/TaskMetadataCatalogProvider";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { MyWorkNewTaskDialogBody } from "./MyWorkNewTaskDialogBody";
import { MyWorkNewTaskDialogShell } from "./MyWorkNewTaskDialogShell";
import { MyWorkNewTaskSuccess } from "./MyWorkNewTaskSuccess";
import { isCreatedTaskHiddenByView } from "./myWorkNewTaskVisibility";
import type { MyWorkViewState } from "./myWorkUtils";
import {
	type CatalogRetryKey,
	type CreatedTask,
	useMyWorkNewTask,
} from "./useMyWorkNewTask";

export interface MyWorkNewTaskDialogProps {
	open: boolean;
	onClose: () => void;
	onCreated: (created: CreatedTask) => void;
	onOpen: (created: CreatedTask) => void;
	view: MyWorkViewState;
}

const FOCUSABLE_SELECTOR =
	"button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

function trapTab(event: KeyboardEvent, panel: HTMLElement) {
	const focusable = Array.from(
		panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
	);
	const first = focusable[0];
	const last = focusable[focusable.length - 1];
	if (!first || !last) return;
	const active = document.activeElement;
	if (event.shiftKey && active === first) {
		event.preventDefault();
		last.focus();
	} else if (!event.shiftKey && active === last) {
		event.preventDefault();
		first.focus();
	}
}

/**
 * File-local dialog behaviour: focus the title on open (and after "Create
 * another"), restore the opener's focus on close, trap Tab inside the panel,
 * and close on Escape unless a create is pending. `escapeRef` lets the body
 * consume Escape first (open picker, title command menu).
 */
function useDialogKeyboard(
	panelRef: RefObject<HTMLDivElement | null>,
	escapeRef: { current: (() => boolean) | undefined },
	pending: boolean,
	showingForm: boolean,
	onClose: () => void,
) {
	useEffect(() => {
		const opener = document.activeElement;
		return () => {
			if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
		};
	}, []);

	useEffect(() => {
		if (showingForm) panelRef.current?.querySelector("textarea")?.focus();
	}, [panelRef, showingForm]);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			const panel = panelRef.current;
			if (!panel) return;
			if (event.key === "Escape") {
				event.preventDefault();
				if (pending || escapeRef.current?.()) return;
				onClose();
			} else if (event.key === "Tab") {
				trapTab(event, panel);
			}
		};
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [panelRef, escapeRef, pending, onClose]);
}

function DialogInner({
	onClose,
	onCreated,
	onOpen,
	view,
}: MyWorkNewTaskDialogProps) {
	const { workspaces } = useWorkspace();
	const [created, setCreated] = useState<CreatedTask | null>(null);
	const handleCreated = useCallback(
		(task: CreatedTask) => {
			setCreated(task);
			onCreated(task);
		},
		[onCreated],
	);
	const retryRef = useRef<((key: CatalogRetryKey) => void) | undefined>(
		undefined,
	);
	const catalogRetry = useCallback(
		(key: CatalogRetryKey) => retryRef.current?.(key),
		[],
	);
	const form = useMyWorkNewTask({ onCreated: handleCreated, catalogRetry });
	const panelRef = useRef<HTMLDivElement>(null);
	const escapeRef = useRef<(() => boolean) | undefined>(undefined);
	useDialogKeyboard(
		panelRef,
		escapeRef,
		form.pending,
		created === null,
		onClose,
	);

	return (
		<MyWorkNewTaskDialogShell
			panelRef={panelRef}
			pending={form.pending}
			onClose={onClose}
		>
			{created ? (
				<MyWorkNewTaskSuccess
					created={created}
					workspaceName={
						workspaces.find((w) => w.id === created.workspaceId)?.name ?? ""
					}
					hiddenByFilters={isCreatedTaskHiddenByView(view, created)}
					onOpen={() => onOpen(created)}
					onCreateAnother={() => {
						form.dispatchMetadata({ type: "reset" });
						// The task just created may have filled the Backlog (#429).
						form.reloadColumns();
						setCreated(null);
					}}
					onClose={onClose}
				/>
			) : (
				<TaskMetadataCatalogProvider
					workspaceId={form.target?.workspaceId ?? null}
				>
					<MyWorkNewTaskDialogBody
						form={form}
						retryRef={retryRef}
						escapeRef={escapeRef}
						onClose={onClose}
					/>
				</TaskMetadataCatalogProvider>
			)}
		</MyWorkNewTaskDialogShell>
	);
}

export default function MyWorkNewTaskDialog(props: MyWorkNewTaskDialogProps) {
	if (!props.open) return null;
	return <DialogInner {...props} />;
}
