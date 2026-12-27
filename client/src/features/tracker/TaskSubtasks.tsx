import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { SubtaskProgress } from "../../shared/SubtaskProgress";
import { Input } from "../../shared/ui";
import { createSubtask } from "../../shared/workItemMutations";
import { SubtaskRows } from "./SubtaskRows";
import type {
	SubtaskCounts,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import { type SubtaskSource, useSubtasks } from "./useSubtasks";

function countSubtasks(subtasks: readonly WorkItem[]): SubtaskCounts {
	const inCategory = (category: string) =>
		subtasks.filter(({ status }) => status.category === category).length;
	const canceled = inCategory("canceled");
	return {
		done: inCategory("completed"),
		total: subtasks.length - canceled,
		canceled,
	};
}

/** A Task's Subtasks with their progress, and a field that adds one (#476). */
export function TaskSubtasks({
	source,
	task,
	statuses,
	className = "",
	onLoads,
	reloadKey,
	showEstimates,
}: {
	source: SubtaskSource;
	task: Pick<WorkItem, "id" | "key" | "projectArchived">;
	statuses?: TrackerVocabulary[];
	className?: string;
	/** Told how often the list was loaded, which each change repeats. */
	onLoads?: (loads: number) => void;
	/** The list loads again when this changes. */
	reloadKey?: string;
	showEstimates?: boolean;
}) {
	const headingId = useId();
	const { loads, ...list } = useSubtasks(source, task.id, task.key, reloadKey);
	useEffect(() => onLoads?.(loads), [loads, onLoads]);
	const [title, setTitle] = useState("");
	const [error, setError] = useState<string | null>(null);
	const savingRef = useRef(false);
	const inputRef = useRef<HTMLInputElement>(null);

	const add = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const form = event.currentTarget;
		const sent = title.trim();
		if (!sent || savingRef.current || source.workspaceId === null) return;
		savingRef.current = true;
		setError(null);
		try {
			await createSubtask(source.workspaceId, task.key, sent);
			// Text typed while this was saving belongs to the next Subtask.
			setTitle((now) => (now.trim() === sent ? "" : now));
			list.reload();
		} catch (err) {
			setError(
				err instanceof Error && "status" in err && Number(err.status) < 500
					? err.message
					: "Couldn't add the Subtask. Check your connection and try again.",
			);
		} finally {
			savingRef.current = false;
			// Ready for the next one, unless the person has moved on.
			const focused = document.activeElement;
			if (focused === document.body || form.contains(focused))
				inputRef.current?.focus();
		}
	};

	return (
		<section aria-labelledby={headingId} className={className}>
			<div className="mb-2 flex items-center gap-2">
				<h2
					id={headingId}
					className="font-medium text-neutral-500 text-xs uppercase tracking-[0.08em]"
				>
					Subtasks
				</h2>
				{list.subtasks && (
					<SubtaskProgress counts={countSubtasks(list.subtasks)} />
				)}
			</div>
			<SubtaskRows
				{...list}
				statuses={statuses}
				showEstimates={showEstimates}
			/>
			{!task.projectArchived && (
				<form
					data-inline-add
					onSubmit={add}
					className="mt-2 flex items-center gap-2"
				>
					<Input
						ref={inputRef}
						aria-label="Add a Subtask"
						placeholder="Add a Subtask"
						value={title}
						onChange={(event) => setTitle(event.target.value)}
						className="min-w-0 flex-1"
					/>
					<button type="submit" className={buttonSecondaryClass}>
						Add
					</button>
				</form>
			)}
			{error && (
				<p role="alert" className="mt-2 text-error-900 text-sm">
					{error}
				</p>
			)}
		</section>
	);
}
