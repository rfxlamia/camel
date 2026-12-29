// #633: the reason to complete an Epic whose Tasks are still open, as for a Phase.
import { type KeyboardEvent, useEffect, useRef } from "react";
import {
	buttonGhostClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { FormField, Textarea } from "../../shared/ui";

export const REASON_MAX = 500;

interface Props {
	id: string;
	/** Tasks of the Epic that are neither completed nor canceled. */
	openTasks: number;
	reason: string;
	saving: boolean;
	/** The server's answer when it refused the completion. */
	error: string | null;
	onReason: (text: string) => void;
	onConfirm: () => void;
	onCancel: () => void;
}

export function EpicCompletion({
	id,
	openTasks,
	reason,
	saving,
	error,
	onReason,
	onConfirm,
	onCancel,
}: Props) {
	const reasonRef = useRef<HTMLTextAreaElement>(null);
	useEffect(() => reasonRef.current?.focus(), []);
	const needed = openTasks > 0;
	const tasks = openTasks === 1 ? "1 open task" : `${openTasks} open tasks`;
	// Escape leaves this panel only; the dialog around it stays.
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Escape") return;
		event.preventDefault();
		onCancel();
	};
	return (
		<section
			aria-label="Complete this epic"
			className="flex flex-col gap-3 rounded-md border border-line bg-subtle p-3"
			onKeyDown={onKeyDown}
		>
			<p id={`${id}-completion`} className="text-sm">
				{needed
					? `This epic has ${tasks}. They stay open. Say why it is done.`
					: "No task is open now. A reason is optional."}
			</p>
			<FormField id={`${id}-reason`} label="Reason" error={error ?? undefined}>
				{(field) => (
					<Textarea
						{...field}
						ref={reasonRef}
						value={reason}
						rows={3}
						maxLength={REASON_MAX}
						onChange={(event) => onReason(event.target.value)}
						className="w-full"
					/>
				)}
			</FormField>
			<div className="flex gap-2">
				<button
					type="button"
					disabled={saving || (needed && reason.trim() === "")}
					onClick={onConfirm}
					className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
				>
					Complete epic
				</button>
				<button
					type="button"
					onClick={onCancel}
					className={`${buttonGhostClass} any-pointer-coarse:min-h-11`}
				>
					Cancel
				</button>
			</div>
		</section>
	);
}
