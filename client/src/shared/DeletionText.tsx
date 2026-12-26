// #557: the questions of a deletion.
import { useId, useRef, useState } from "react";
import { buttonPrimaryClass, buttonSecondaryClass } from "./atomClasses";
import { ModalDialog } from "./ModalDialog";
import { PreviewGroups } from "./PreviewGroups";
import { Select } from "./ui";
import type {
	Deletion,
	DeletionChoices,
	PromptAnswer,
} from "./workItemPrompts";

export function DeletionText({ deletion }: { deletion: Deletion }) {
	return (
		<>
			<p className="mt-3 break-words text-sm">{deletion.item.title}</p>
			{deletion.groups.length > 0 && (
				<PreviewGroups label="What happens" groups={deletion.groups} />
			)}
			<p className="mt-3 text-muted text-sm">
				You can restore it from Trash for 30 days.
			</p>
		</>
	);
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Asks where the work under an item goes; the preview follows. */
export function DeletionChoicesDialog({
	choices: { item, counts, destinations },
	changed,
	onAnswer,
}: {
	choices: DeletionChoices;
	changed: boolean;
	onAnswer: (answer: PromptAnswer) => void;
}) {
	const name = useId();
	const cancelRef = useRef<HTMLButtonElement>(null);
	const [children, setChildren] = useState<"keep" | "move" | "delete">("keep");
	const [chosen, setChosen] = useState<number>();
	const moveToId = chosen ?? destinations[0]?.id;
	const epic = item.type === "epic";
	const under = epic
		? `${count(counts.tasks, "Task")}${
				counts.subtasks ? ` with ${count(counts.subtasks, "Subtask")}` : ""
			}`
		: count(counts.subtasks, "Subtask");
	const options = [
		["keep", epic ? "Keep the Tasks without an Epic" : "Keep them as Tasks"],
		["move", `Move them to another ${epic ? "Epic" : "Task"}`],
		["delete", "Delete them too"],
	] as const;

	return (
		<ModalDialog
			title={`Delete ${item.key}?`}
			busy={false}
			onClose={() => onAnswer(false)}
			initialFocusRef={cancelRef}
		>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					onAnswer(children === "move" ? { children, moveToId } : { children });
				}}
			>
				{changed && (
					<p role="alert" className="mt-3 text-sm text-warning-900">
						This work changed in the meantime. Please choose again.
					</p>
				)}
				<p className="mt-3 break-words text-sm">{item.title}</p>
				<fieldset className="mt-3">
					<legend className="text-muted text-sm">
						It has {under}. What happens to them?
					</legend>
					{options.map(([value, label]) => (
						<label
							key={value}
							className="flex min-h-8 items-center gap-2 text-sm any-pointer-coarse:min-h-11"
						>
							<input
								type="radio"
								name={name}
								checked={children === value}
								disabled={value === "move" && destinations.length === 0}
								onChange={() => setChildren(value)}
								className="accent-primary-600"
							/>
							{label}
						</label>
					))}
					{children === "move" && (
						<Select
							aria-label="Move to"
							value={moveToId}
							onChange={(event) => setChosen(Number(event.target.value))}
							className="mt-1 w-full"
						>
							{destinations.map((destination) => (
								<option key={destination.id} value={destination.id}>
									{destination.key} {destination.title}
								</option>
							))}
						</Select>
					)}
				</fieldset>
				<div className="mt-4 flex justify-end gap-2">
					<button
						ref={cancelRef}
						type="button"
						onClick={() => onAnswer(false)}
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
