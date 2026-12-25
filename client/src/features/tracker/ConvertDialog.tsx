import { useId, useRef, useState } from "react";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { ModalDialog } from "../../shared/ModalDialog";
import { Select } from "../../shared/ui";
import type { ConvertRequest } from "../../shared/workItemConvert";
import type { ConvertTarget } from "./convertContext";
import type { WorkItem } from "./trackerTypes";

function Choice({
	name,
	checked,
	disabled,
	onChoose,
	children,
}: {
	name: string;
	checked: boolean;
	disabled?: boolean;
	onChoose: () => void;
	children: string;
}) {
	return (
		<label className="flex min-h-8 items-center gap-2 text-sm any-pointer-coarse:min-h-11">
			<input
				type="radio"
				name={name}
				checked={checked}
				disabled={disabled}
				onChange={onChoose}
				className="accent-primary-600"
			/>
			{children}
		</label>
	);
}

/** Asks what a Task or an Epic becomes; the preview follows. */
export function ConvertDialog({
	target: { type, item },
	parents,
	tasks,
	onClose,
	onSubmit,
}: {
	target: ConvertTarget;
	parents: WorkItem[];
	/** The Tasks of an Epic. */
	tasks: WorkItem[];
	onClose: () => void;
	onSubmit: (request: ConvertRequest) => void;
}) {
	const name = useId();
	const cancelRef = useRef<HTMLButtonElement>(null);
	const [to, setTo] = useState<"subtask" | "epic">(
		parents.length > 0 ? "subtask" : "epic",
	);
	const [chosen, setParentId] = useState<number>();
	// A live update can take the chosen Task away.
	const parentId = parents.some(({ id }) => id === chosen)
		? chosen
		: parents[0]?.id;
	const taskCount = tasks.length;
	// A Subtask cannot have Subtasks of its own.
	const tooDeep = tasks.some(
		({ subtasks }) => (subtasks?.total ?? 0) + (subtasks?.canceled ?? 0) > 0,
	);
	const [children, setChildren] = useState<"detach" | "subtasks">("detach");

	const request = (): ConvertRequest => {
		const { version } = item;
		if (type === "epic") return { version, to: "task", children };
		return to === "epic"
			? { version, to }
			: // The preview lists the Subtasks that become Tasks.
				{ version, to, parentId, children: "promote" };
	};

	return (
		<ModalDialog
			title={`Convert ${item.key}`}
			busy={false}
			onClose={onClose}
			initialFocusRef={cancelRef}
		>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					onSubmit(request());
				}}
			>
				<p className="mt-3 break-words text-sm">{item.title}</p>
				{type === "epic" ? (
					<fieldset className="mt-3">
						<legend className="text-muted text-sm">
							It becomes a Task. It has {taskCount}{" "}
							{taskCount === 1 ? "Task" : "Tasks"}:
						</legend>
						<Choice
							name={name}
							checked={children === "detach"}
							onChoose={() => setChildren("detach")}
						>
							They stay Tasks without an Epic
						</Choice>
						<Choice
							name={name}
							checked={children === "subtasks"}
							disabled={tooDeep}
							onChoose={() => setChildren("subtasks")}
						>
							They become its Subtasks
						</Choice>
						{tooDeep && (
							<p className="text-muted text-xs">
								Not possible: a Task here has Subtasks of its own.
							</p>
						)}
					</fieldset>
				) : (
					<fieldset className="mt-3">
						<legend className="text-muted text-sm">It becomes:</legend>
						<Choice
							name={name}
							checked={to === "subtask"}
							disabled={parents.length === 0}
							onChoose={() => setTo("subtask")}
						>
							A Subtask of another Task
						</Choice>
						{to === "subtask" && (
							<Select
								aria-label="Parent Task"
								value={parentId}
								onChange={(event) => setParentId(Number(event.target.value))}
								className="mt-1 mb-2 w-full"
							>
								{parents.map((parent) => (
									<option key={parent.id} value={parent.id}>
										{parent.key} {parent.title}
									</option>
								))}
							</Select>
						)}
						<Choice
							name={name}
							checked={to === "epic"}
							onChoose={() => setTo("epic")}
						>
							An Epic
						</Choice>
					</fieldset>
				)}
				<p className="mt-2 text-muted text-sm">
					You see what changes before anything is saved.
				</p>
				<div className="mt-4 flex justify-end gap-2">
					<button
						ref={cancelRef}
						type="button"
						onClick={onClose}
						className={buttonSecondaryClass}
					>
						Cancel
					</button>
					<button type="submit" className={buttonPrimaryClass}>
						Review changes
					</button>
				</div>
			</form>
		</ModalDialog>
	);
}
