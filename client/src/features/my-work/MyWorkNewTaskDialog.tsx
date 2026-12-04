import { X } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { TaskMetadataCatalogProvider } from "../../shared/TaskMetadataCatalogProvider";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { MyWorkNewTaskDialogBody } from "./MyWorkNewTaskDialogBody";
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

	return (
		<div className="fixed inset-0 z-50 flex items-end justify-center bg-neutral-900/40 backdrop-blur-[2px] md:items-start md:p-4 md:pt-[10vh]">
			<div
				className="absolute inset-0"
				data-testid="my-work-new-task-backdrop"
				onMouseDown={onClose}
				aria-hidden
			/>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="my-work-new-task-title"
				className="relative flex max-h-[92vh] w-full flex-col overflow-y-auto rounded-t-lg border border-neutral-200 bg-white shadow-[0_16px_48px_rgba(23,42,62,0.18)] md:max-w-xl md:rounded-lg"
			>
				<header className="flex items-center justify-between px-4 pt-3.5 pb-1 md:px-5">
					<h2
						id="my-work-new-task-title"
						className="font-medium text-neutral-900 text-sm"
					>
						New task
					</h2>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close dialog"
						className="rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					>
						<X size={16} aria-hidden />
					</button>
				</header>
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
							onClose={onClose}
						/>
					</TaskMetadataCatalogProvider>
				)}
			</div>
		</div>
	);
}

export default function MyWorkNewTaskDialog(props: MyWorkNewTaskDialogProps) {
	if (!props.open) return null;
	return <DialogInner {...props} />;
}
