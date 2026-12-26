import { Plus, TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { buttonSecondaryClass, linkClass } from "../../shared/atomClasses";
import { TrackerPropertyPicker } from "../../shared/TrackerPropertyPicker";
import type { WorkItem } from "./trackerTypes";

interface Props {
	name: string;
	/** Accessible name of the add button; starts with its visible "Add task". */
	addLabel: string;
	tasks: WorkItem[];
	/** Text below a task whose dates conflict with the link, by task id. */
	conflicts: Map<number, string>;
	candidates: WorkItem[];
	saving: boolean;
	/** Links of an archived project (#564) can only be opened. */
	readOnly?: boolean;
	pickerOpen: boolean;
	onPickerOpenChange: (open: boolean) => void;
	onOpenItem: (key: string) => void;
	onAdd: (id: number) => void;
	onRemove: (id: number) => void;
}

/** One direction of a task's links, with its own add and remove controls. */
export function TrackerDependencyGroup({
	name,
	addLabel,
	tasks,
	conflicts,
	candidates,
	saving,
	readOnly = false,
	pickerOpen,
	onPickerOpenChange,
	onOpenItem,
	onAdd,
	onRemove,
}: Props) {
	const headingId = useId();
	const adderRef = useRef<HTMLDivElement>(null);
	/** The row being removed; its button takes the focus with it when it goes. */
	const removingId = useRef<number | null>(null);

	useEffect(() => {
		const id = removingId.current;
		if (id === null || tasks.some((task) => task.id === id)) return;
		removingId.current = null;
		if (document.activeElement && document.activeElement !== document.body)
			return;
		adderRef.current
			?.querySelector<HTMLElement>('button[aria-haspopup="listbox"]')
			?.focus();
	}, [tasks]);

	return (
		<div role="group" aria-labelledby={headingId}>
			<h3 id={headingId} className="font-semibold text-content text-sm">
				{name}
			</h3>
			{tasks.length === 0 ? (
				<p className="mt-1 text-muted text-sm">No tasks linked.</p>
			) : (
				<ul className="mt-1 divide-y divide-line">
					{tasks.map((task) => (
						<li key={task.id} className="py-1.5">
							<div className="flex min-h-8 items-center gap-3">
								<button
									type="button"
									onClick={() => onOpenItem(task.key)}
									className={`${linkClass} min-w-0 flex-1 truncate text-left text-sm any-pointer-coarse:min-h-11`}
								>
									<span className="font-normal text-muted tabular-nums">
										{task.key}
									</span>{" "}
									{task.title}
								</button>
								{!readOnly && (
									<button
										type="button"
										aria-label={`Remove ${task.key} ${task.title} from ${name}`}
										aria-disabled={saving}
										onClick={() => {
											if (!saving) removingId.current = task.id;
											onRemove(task.id);
										}}
										className={`${buttonSecondaryClass} shrink-0 any-pointer-coarse:min-h-11`}
									>
										Remove
									</button>
								)}
							</div>
							{conflicts.has(task.id) && (
								<p className="mt-0.5 flex items-start gap-1.5 text-error-900 text-sm">
									<TriangleAlert
										size={14}
										aria-hidden
										className="mt-1 shrink-0 text-error-500"
									/>
									<span>{conflicts.get(task.id)}</span>
								</p>
							)}
						</li>
					))}
				</ul>
			)}
			{!readOnly && (
				<div ref={adderRef} className="mt-2">
					<TrackerPropertyPicker
						placeholder="Add task"
						triggerLabel={addLabel}
						icon={<Plus size={14} aria-hidden />}
						searchPlaceholder="Search tasks…"
						inFlow
						numberKeys={false}
						options={candidates.map((task) => ({
							id: String(task.id),
							label: task.title,
							hint: task.key,
							selected: false,
						}))}
						open={pickerOpen}
						onOpenChange={onPickerOpenChange}
						onSelect={(id) => onAdd(Number(id))}
					/>
				</div>
			)}
		</div>
	);
}
