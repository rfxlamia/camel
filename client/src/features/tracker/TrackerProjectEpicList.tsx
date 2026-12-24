import { CircleDashed, Target } from "lucide-react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { ListEditorContext, type ListEditors } from "./ListRow";
import { GroupedList } from "./TrackerItemsList";
import TrackerPhaseSection from "./TrackerPhaseSection";
import type { WorkItem } from "./trackerTypes";
import { matchesEpic, type ProjectEpicFilter } from "./useProjectEpicFilter";
import type { ProjectEpics } from "./useProjectEpics";

interface Props {
	epics: ProjectEpics;
	epicFilter: ProjectEpicFilter;
	editors: ListEditors;
	collapsedKeys: Set<string>;
	onToggleGroup: (key: string) => void;
	onAddTask: (epicId?: number) => void;
}

interface Group {
	key: string;
	label: string;
	items: WorkItem[];
	/** Left out where the server would refuse a new task. */
	onAdd?: () => void;
}

/** The project's Tasks under their Epic, across phases, then those without. */
export function TrackerProjectEpicList({
	epics: { epics, loaded, failed, reload },
	epicFilter: { filter, itemsByPhase },
	editors,
	collapsedKeys,
	onToggleGroup,
	onAddTask,
}: Props) {
	if (!loaded) {
		return failed ? (
			<div
				role="alert"
				className="flex flex-wrap items-center gap-3 px-4 py-4 text-sm md:px-6"
			>
				<p className="text-error-700">Couldn't load this project's Epics.</p>
				<button
					type="button"
					onClick={() => void reload()}
					className={buttonSecondaryClass}
				>
					Try again
				</button>
			</div>
		) : (
			<p className="px-4 py-8 text-center text-muted text-sm">Loading…</p>
		);
	}

	const items = [...itemsByPhase.values()].flat();
	const known = new Set(epics.map((epic) => epic.id));
	const strays = items.filter(
		(item) => item.epicId != null && !known.has(item.epicId),
	);
	const groups: Group[] = [
		...epics
			.filter((epic) => filter === null || filter === epic.id)
			.map((epic) => ({
				key: `epic-${epic.id}`,
				label: `${epic.key} ${epic.title}`,
				items: items.filter((item) => matchesEpic(item, epic.id)),
				onAdd: epic.state === "done" ? undefined : () => onAddTask(epic.id),
			})),
		// Tasks can arrive just before their new Epic does.
		...(strays.length > 0
			? [{ key: "epic-other", label: "Another Epic", items: strays }]
			: []),
		...(filter === null || filter === "none"
			? [
					{
						key: "no-epic",
						label: "No Epic",
						items: items.filter((item) => matchesEpic(item, "none")),
						onAdd: () => onAddTask(),
					},
				]
			: []),
	];

	return (
		<ListEditorContext.Provider value={editors}>
			<GroupedList
				visibleGroups={groups}
				itemCount={items.length}
				groupLabel="Epic"
				icon={({ key }) =>
					key === "no-epic" ? <CircleDashed size={14} /> : <Target size={14} />
				}
				renderGroup={(group) => (
					<TrackerPhaseSection
						key={group.key}
						phase={null}
						sectionKey={group.key}
						label={group.label}
						items={group.items}
						collapsed={collapsedKeys.has(group.key)}
						onToggle={() => onToggleGroup(group.key)}
						onAddTask={group.onAdd}
					/>
				)}
			/>
		</ListEditorContext.Provider>
	);
}
