import { useEffect, useRef, useSyncExternalStore } from "react";
import {
	buttonDestructiveClass,
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "./atomClasses";
import { ConversionText, conversionTitle } from "./ConversionText";
import { DeletionChoicesDialog, DeletionText } from "./DeletionText";
import { ModalDialog } from "./ModalDialog";
import { MoveTaskText, moveButton, moveTitle } from "./MoveTaskText";
import { PreviewGroups } from "./PreviewGroups";
import { useShowToast } from "./ToastContext";
import {
	hostWorkItemPrompts,
	type PromptAnswer,
	pendingWorkItemPrompts,
	subscribeToWorkItemPrompts,
	type WorkItemPrompt,
} from "./workItemPrompts";

function ChangedNote() {
	return (
		<p role="alert" className="mt-3 text-sm text-warning-900">
			This work changed in the meantime, so nothing was saved yet. Please check
			again.
		</p>
	);
}

function ReopenText({
	ancestors,
}: Extract<WorkItemPrompt, { kind: "reopen" }>) {
	return (
		<>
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

/** The title of a question and its two answers. */
function wordsOf(
	prompt: Exclude<WorkItemPrompt, { kind: "delete_choices" }>,
): [string, string, string] {
	switch (prompt.kind) {
		case "restore":
			return [`Restore ${prompt.restore.item.key}?`, "Cancel", "Restore"];
		case "delete":
			return [`Delete ${prompt.deletion.item.key}?`, "Cancel", "Move to Trash"];
		case "reopen":
			return ["Reopen completed work?", "Cancel", "Reopen and continue"];
		case "move":
			return [moveTitle(prompt.move), "Cancel", moveButton(prompt.move)];
		case "convert":
			return [conversionTitle(prompt.conversion), "Cancel", "Convert"];
		case "complete":
			return [`Complete ${prompt.task.key}?`, "Not now", "Complete task"];
	}
}

function PromptDialog({
	prompt,
	onAnswer,
}: {
	prompt: Exclude<WorkItemPrompt, { kind: "delete_choices" }>;
	onAnswer: (yes: boolean) => void;
}) {
	const noRef = useRef<HTMLButtonElement>(null);
	const [title, no, yes] = wordsOf(prompt);
	return (
		<ModalDialog
			title={title}
			busy={false}
			onClose={() => onAnswer(false)}
			initialFocusRef={noRef}
		>
			{"changed" in prompt && prompt.changed && <ChangedNote />}
			{prompt.kind === "reopen" && <ReopenText {...prompt} />}
			{prompt.kind === "delete" && <DeletionText deletion={prompt.deletion} />}
			{prompt.kind === "restore" && (
				<>
					<p className="mt-3 break-words text-sm">
						{prompt.restore.item.title}
					</p>
					<PreviewGroups label="What happens" groups={prompt.restore.groups} />
				</>
			)}
			{prompt.kind === "move" && <MoveTaskText move={prompt.move} />}
			{prompt.kind === "convert" && (
				<ConversionText conversion={prompt.conversion} />
			)}
			{prompt.kind === "complete" && <CompleteText {...prompt} />}
			<div className="mt-4 flex justify-end gap-2">
				<button
					ref={noRef}
					type="button"
					onClick={() => onAnswer(false)}
					className={buttonSecondaryClass}
				>
					{no}
				</button>
				<button
					type="button"
					onClick={() => onAnswer(true)}
					className={
						prompt.kind === "delete"
							? buttonDestructiveClass
							: buttonPrimaryClass
					}
				>
					{yes}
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
	const { id, prompt } = current;
	const answer = current.answer as (answer: PromptAnswer) => void;
	return prompt.kind === "delete_choices" ? (
		<DeletionChoicesDialog
			key={id}
			choices={prompt.choices}
			changed={prompt.changed}
			onAnswer={answer}
		/>
	) : (
		<PromptDialog key={id} prompt={prompt} onAnswer={answer} />
	);
}
