import {
	ChevronRight,
	PanelLeftClose,
	PanelLeftOpen,
	Plus,
} from "lucide-react";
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
	onOpen,
}: {
	epics: ProjectEpics;
	items: WorkItem[];
	filter: PlanningFilter;
	createRef: RefObject<HTMLButtonElement | null>;
	onCreate: () => void;
	/** Opens the Epic's drawer; `button` gets the focus back when it closes. */
	onOpen: (id: number, button: HTMLButtonElement) => void;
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
						{findEpics(epics.epics, "").map(({ id, key, title }) => {
							const progress = rollup(groups.get(id) ?? []);
							return (
								<div key={id} className="group relative">
									<button
										type="button"
										className={`${row} group-hover:pr-9 group-focus-within:pr-9 any-pointer-coarse:pr-12`}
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
									<button
										type="button"
										aria-label={`Manage epic ${key}`}
										title="Manage epic"
										onClick={(event) => onOpen(id, event.currentTarget)}
										className="absolute top-1/2 right-1 inline-flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md bg-white text-muted opacity-0 hover:bg-contrast hover:text-content focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-focus group-hover:opacity-100 group-focus-within:opacity-100 any-pointer-coarse:size-11 any-pointer-coarse:opacity-100"
									>
										<ChevronRight size={16} aria-hidden />
									</button>
								</div>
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
