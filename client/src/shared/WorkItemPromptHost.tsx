import { useEffect, useRef, useState, useSyncExternalStore } from "react";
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
	type ColumnCandidate,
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

function ColumnText({
	columns,
	chosen,
	onChoose,
}: {
	columns: ColumnCandidate[];
	chosen: number;
	onChoose: (id: number) => void;
}) {
	return (
		<fieldset className="mt-3 space-y-1">
			<legend className="text-muted text-sm">
				More than one column has this status.
			</legend>
			{columns.map(({ id, title }) => (
				<label key={id} className="flex items-center gap-2 py-1 text-sm">
					<input
						type="radio"
						name="column"
						checked={chosen === id}
						onChange={() => onChoose(id)}
						className="h-4 w-4 accent-primary-600"
					/>
					<span className="min-w-0 break-words">{title}</span>
				</label>
			))}
		</fieldset>
	);
}

/** The title of a question and its two answers. */
function wordsOf(
	prompt: Exclude<WorkItemPrompt, { kind: "delete_choices" }>,
): [string, string, string] {
	switch (prompt.kind) {
		case "restore":
			return [
				`Restore ${prompt.restore.item.key || prompt.restore.item.title}?`,
				"Cancel",
				"Restore",
			];
		case "delete":
			return [`Delete ${prompt.deletion.item.key}?`, "Cancel", "Move to Trash"];
		case "column":
			return ["Which column?", "Cancel", "Move"];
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
	onAnswer: (yes: PromptAnswer) => void;
}) {
	const projectRef = useRef<HTMLSelectElement>(null);
	const noRef = useRef<HTMLButtonElement>(null);
	const [title, no, yes] = wordsOf(prompt);
	const [columnId, setColumnId] = useState(
		prompt.kind === "column" ? prompt.columns[0].id : 0,
	);
	const columns = prompt.kind === "move" ? prompt.move.columns : undefined;
	const [chosen, setChosen] = useState<Record<number, number>>(() =>
		Object.fromEntries(
			(columns?.rows ?? []).flatMap(({ from, suggested }) =>
				suggested === null ? [] : [[from.id, suggested]],
			),
		),
	);
	const unanswered = columns?.rows.some(({ from }) => !chosen[from.id]);
	const accept = (): PromptAnswer => {
		if (prompt.kind === "column") return columnId;
		if (prompt.kind !== "move") return true;
		return {
			moveColumns: columns?.rows.map(({ from }) => ({
				from: from.id,
				to: chosen[from.id],
			})),
		};
	};
	return (
		<ModalDialog
			title={title}
			busy={false}
			onClose={() => onAnswer(false)}
			initialFocusRef={
				prompt.kind === "move" && prompt.picked ? projectRef : noRef
			}
		>
			{"changed" in prompt && prompt.changed && <ChangedNote />}
			{prompt.kind === "column" && (
				<ColumnText {...prompt} chosen={columnId} onChoose={setColumnId} />
			)}
			{prompt.kind === "reopen" && <ReopenText {...prompt} />}
			{prompt.kind === "delete" && <DeletionText deletion={prompt.deletion} />}
			{prompt.kind === "restore" && (
				<>
					{prompt.restore.item.key && (
						<p className="mt-3 break-words text-sm">
							{prompt.restore.item.title}
						</p>
					)}
					<PreviewGroups label="What happens" groups={prompt.restore.groups} />
				</>
			)}
			{prompt.kind === "move" && (
				<MoveTaskText
					move={prompt.move}
					chosen={chosen}
					onChoose={(from, to) => setChosen((now) => ({ ...now, [from]: to }))}
					onProject={(projectId) =>
						// An Epic's body takes no phase.
						onAnswer(
							"tasks" in prompt.move
								? { projectId }
								: { projectId, phaseId: null },
						)
					}
					projectRef={projectRef}
				/>
			)}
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
					onClick={() => onAnswer(accept())}
					disabled={unanswered}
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
	const { id, prompt, answer } = current;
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
