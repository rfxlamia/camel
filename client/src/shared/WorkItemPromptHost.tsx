import { useEffect, useRef, useSyncExternalStore } from "react";
import { buttonPrimaryClass, buttonSecondaryClass } from "./atomClasses";
import { ModalDialog } from "./ModalDialog";
import { useShowToast } from "./ToastContext";
import {
	hostWorkItemPrompts,
	pendingWorkItemPrompts,
	subscribeToWorkItemPrompts,
	type WorkItemPrompt,
} from "./workItemPrompts";

function ReopenText({
	ancestors,
	changed,
}: Extract<WorkItemPrompt, { kind: "reopen" }>) {
	return (
		<>
			{changed && (
				<p role="alert" className="mt-3 text-sm text-warning-900">
					This work changed in the meantime, so nothing was saved yet. Please
					check again.
				</p>
			)}
			<p className="mt-3 text-muted text-sm">
				Your change needs this completed work to be open. It will be reopened
				together with your change:
			</p>
			<ul className="mt-2 space-y-1 text-sm">
				{ancestors.map(({ id, key, title, type }) => (
					<li key={id} className="break-words">
						<span className="text-muted">
							{type === "epic" ? "Epic" : "Task"} {key}
						</span>{" "}
						{title}
					</li>
				))}
			</ul>
		</>
	);
}

function CompleteText({
	task,
	warning,
}: Extract<WorkItemPrompt, { kind: "complete" }>) {
	return (
		<>
			<p className="mt-3 break-words text-sm">
				<span className="text-muted">Task {task.key}</span> {task.title}
			</p>
			<p className="mt-2 text-muted text-sm">
				It has no open Subtasks left. Do you want to complete it too?
			</p>
			{warning && <p className="mt-2 text-sm text-warning-900">{warning}</p>}
		</>
	);
}

function PromptDialog({
	prompt,
	onAnswer,
}: {
	prompt: WorkItemPrompt;
	onAnswer: (yes: boolean) => void;
}) {
	const noRef = useRef<HTMLButtonElement>(null);
	const reopen = prompt.kind === "reopen";
	return (
		<ModalDialog
			title={reopen ? "Reopen completed work?" : `Complete ${prompt.task.key}?`}
			busy={false}
			onClose={() => onAnswer(false)}
			initialFocusRef={noRef}
		>
			{reopen ? <ReopenText {...prompt} /> : <CompleteText {...prompt} />}
			<div className="mt-4 flex justify-end gap-2">
				<button
					ref={noRef}
					type="button"
					onClick={() => onAnswer(false)}
					className={buttonSecondaryClass}
				>
					{reopen ? "Cancel" : "Not now"}
				</button>
				<button
					type="button"
					onClick={() => onAnswer(true)}
					className={buttonPrimaryClass}
				>
					{reopen ? "Reopen and continue" : "Complete task"}
				</button>
			</div>
		</ModalDialog>
	);
}

/** Shows the questions of `workItemPrompts`, one at a time. */
export function WorkItemPromptHost() {
	const showToast = useShowToast();
	const [current] = useSyncExternalStore(
		subscribeToWorkItemPrompts,
		pendingWorkItemPrompts,
	);
	useEffect(() => hostWorkItemPrompts(showToast), [showToast]);
	if (!current) return null;
	return (
		<PromptDialog
			key={current.id}
			prompt={current.prompt}
			onAnswer={current.answer}
		/>
	);
}
