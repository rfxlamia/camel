import { PanelLeftClose, PanelLeftOpen, Plus } from "lucide-react";
import { type RefObject, useMemo, useState } from "react";
import { buttonGhostClass } from "../../shared/atomClasses";
import { rollup } from "../../shared/trackerRollup";
import { EpicListMessage, EpicMark, findEpics } from "./EpicList";
import type { WorkItem } from "./trackerTypes";
import type { PlanningFilter } from "./usePlanningFilter";
import type { ProjectEpics } from "./useProjectEpics";

export function PlanningEpicPanel({
	epics,
	items,
	filter,
	createRef,
	onCreate,
}: {
	epics: ProjectEpics;
	items: WorkItem[];
	filter: PlanningFilter;
	createRef: RefObject<HTMLButtonElement | null>;
	onCreate: () => void;
}) {
	const [expanded, setExpanded] = useState(true);
	const Toggle = expanded ? PanelLeftClose : PanelLeftOpen;
	const groups = useMemo(() => {
		const result = new Map<number, WorkItem[]>();
		for (const item of items) {
			if (item.epicId == null) continue;
			const group = result.get(item.epicId);
			if (group) group.push(item);
			else result.set(item.epicId, [item]);
		}
		return result;
	}, [items]);
	const row =
		"flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-subtle aria-pressed:bg-primary-100 aria-pressed:text-primary-800 focus-visible:outline-focus any-pointer-coarse:min-h-11";
	return (
		<aside
			aria-label="Epics"
			className="hidden shrink-0 self-start @min-[68rem]/project:block"
		>
			<div
				className={
					expanded ? "w-52 rounded-lg border border-line bg-white p-2" : "w-9"
				}
			>
				<div className="flex items-center justify-between">
					{expanded && <h2 className="px-2 font-bold text-sm">Epics</h2>}
					<button
						type="button"
						className={buttonGhostClass + " size-9 p-0"}
						aria-label={expanded ? "Collapse epics" : "Expand epics"}
						aria-expanded={expanded}
						onClick={() => setExpanded(!expanded)}
					>
						<Toggle size={17} aria-hidden />
					</button>
				</div>
				<div hidden={!expanded}>
					<button
						type="button"
						className={row}
						aria-pressed={!filter.chosen.length}
						onClick={filter.clear}
					>
						All epics
					</button>
					<div className="my-1 max-h-[50dvh] overflow-y-auto p-1">
						{!epics.epics.length && <EpicListMessage epics={epics} query="" />}
						{findEpics(epics.epics, "").map(({ id, title }) => {
							const progress = rollup(groups.get(id) ?? []);
							return (
								<button
									key={id}
									type="button"
									className={row}
									aria-pressed={filter.chosen.includes(id)}
									onClick={() => filter.toggle(id)}
								>
									<EpicMark id={id} />
									<span className="min-w-0 flex-1 truncate" title={title}>
										{title}
									</span>
									{progress.kind === "percent" && (
										<span className="text-muted text-xs tabular-nums">
											{progress.completed}/{progress.total}
											<span className="sr-only"> tasks done</span>
										</span>
									)}
								</button>
							);
						})}
					</div>
					<button
						type="button"
						className={row}
						aria-pressed={filter.chosen.includes("none")}
						onClick={() => filter.toggle("none")}
					>
						No epic
					</button>
					<div className="mt-1 border-line border-t pt-1">
						<button
							ref={createRef}
							type="button"
							onClick={onCreate}
							className={buttonGhostClass}
						>
							<Plus size={15} aria-hidden />
							New epic
						</button>
					</div>
				</div>
			</div>
		</aside>
	);
}
