import { CloudOff, ListTodo, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router";
import { useBoard } from "../features/board";
import {
	type RevealTrackerGroup,
	TrackerCreateModal,
	TrackerItemsList,
	TrackerListToolbar,
	TrackerProjectCreateModal,
	TrackerProjectsTab,
	type TrackerTab,
	useTrackerListData,
} from "../features/tracker";
import { useShowToast } from "../shared/ToastContext";
import { partitionTrackerSearch } from "../shared/trackerSearch";
import { groupItems, type TrackerGroupBy } from "../shared/trackerUtils";
import {
	readTrackerGroupBy,
	writeTrackerGroupBy,
} from "../shared/trackerViewPrefs";
import { useWorkspace } from "../shared/WorkspaceContext";

type CreateDefaults = { statusId?: number; projectId?: number };

/** Remount per workspace so no row, project or pending write crosses over. */
export default function TrackerPage() {
	const { activeWorkspaceId } = useWorkspace();
	return <TrackerPageContent key={activeWorkspaceId ?? "none"} />;
}

function TrackerPageContent() {
	const { activeWorkspaceId } = useWorkspace();
	const { subscribeTrackerEvents, registerRefreshTrackerList } = useBoard();
	const showToast = useShowToast();
	const location = useLocation();
	const [searchParams, setSearchParams] = useSearchParams();
	const [search, setSearch] = useState("");
	const [groupBy, setGroupBy] = useState<TrackerGroupBy>("status");
	const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(new Set());
	const [createOpen, setCreateOpen] = useState(false);
	const [projectCreateOpen, setProjectCreateOpen] = useState(false);
	const [createDefaults, setCreateDefaults] = useState<CreateDefaults>({});
	/** Set while this page is the one changing the location, not the router. */
	const skipCollapseResetRef = useRef(false);

	const revealGroup: RevealTrackerGroup = (groupKey, onlyWhen) => {
		setCollapsedKeys((prev) => {
			if (onlyWhen !== undefined && groupBy !== onlyWhen) return prev;
			if (!prev.has(groupKey)) return prev;
			const next = new Set(prev);
			next.delete(groupKey);
			return next;
		});
	};

	const {
		statuses,
		priorities,
		items,
		projects,
		labels,
		members,
		labelsLoadState,
		membersLoadState,
		loading,
		loadFailed,
		sessionCreatedStatusIds,
		loadData,
		changeDate,
		changeStatus,
		changeProject,
		changePriority,
		changePhase,
		changeAssignee,
		changeLabel,
	} = useTrackerListData({
		workspaceId: activeWorkspaceId,
		showToast,
		subscribeTrackerEvents,
		registerRefreshTrackerList,
		revealGroup,
	});

	const tab: TrackerTab =
		searchParams.get("tab") === "projects" ? "projects" : "items";

	const selectTab = (next: TrackerTab) => {
		// Rewriting the query string mints a fresh location key, which would
		// otherwise read as a re-navigation to /tracker and wipe collapse state.
		skipCollapseResetRef.current = true;
		setSearchParams(
			(prev) => {
				const params = new URLSearchParams(prev);
				if (next === "items") params.delete("tab");
				else params.set("tab", next);
				return params;
			},
			{ replace: true },
		);
	};

	// Reset in-memory collapse when React Router re-navigates to /tracker,
	// but not when this page rewrote the query string itself.
	// biome-ignore lint/correctness/useExhaustiveDependencies: location.key is the intentional trigger
	useEffect(() => {
		if (skipCollapseResetRef.current) {
			skipCollapseResetRef.current = false;
			return;
		}
		setCollapsedKeys(new Set());
	}, [location.key]);

	useEffect(() => {
		if (activeWorkspaceId === null) return;
		setGroupBy(readTrackerGroupBy(activeWorkspaceId));
	}, [activeWorkspaceId]);

	const changeGroupBy = (next: TrackerGroupBy) => {
		setGroupBy(next);
		if (activeWorkspaceId !== null)
			writeTrackerGroupBy(activeWorkspaceId, next);
	};

	const { filteredItems, visibleProjects, searchActive } = useMemo(
		() => partitionTrackerSearch(items, projects, search),
		[items, projects, search],
	);

	const groups = useMemo(
		() =>
			groupItems(filteredItems, groupBy, { statuses, priorities, projects }),
		[filteredItems, groupBy, statuses, priorities, projects],
	);

	const openCreate = (defaults: CreateDefaults = {}) => {
		setCreateDefaults(defaults);
		setCreateOpen(true);
	};

	const toggleSection = (key: string) => {
		setCollapsedKeys((prev) => {
			const next = new Set(prev);
			if (next.has(key)) next.delete(key);
			else next.add(key);
			return next;
		});
	};

	if (activeWorkspaceId === null) return null;

	const projectsTab = tab === "projects";

	return (
		<div className="min-h-full">
			<TrackerListToolbar
				tab={tab}
				onTabChange={selectTab}
				itemCount={items.length}
				projectCount={projects.length}
				visibleCount={
					projectsTab ? visibleProjects.length : filteredItems.length
				}
				search={search}
				onSearchChange={setSearch}
				groupBy={groupBy}
				onGroupByChange={changeGroupBy}
				onNewItem={() => openCreate()}
				onNewProject={() => setProjectCreateOpen(true)}
			/>

			{loadFailed && items.length === 0 && projects.length === 0 ? (
				<div className="flex flex-col items-center px-4 py-16 text-center md:px-6">
					<CloudOff size={20} className="text-neutral-400" aria-hidden />
					<p className="mt-3 font-medium text-neutral-900 text-sm">
						Couldn't load the tracker
					</p>
					<p className="mt-1 max-w-sm text-neutral-600 text-sm">
						Check your connection and try again.
					</p>
					<button
						type="button"
						onClick={() => void loadData()}
						disabled={loading}
						className="mt-4 inline-flex h-8 items-center rounded-full border border-neutral-300 bg-neutral-100 px-3 font-medium text-primary-700 text-sm transition-colors hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:text-neutral-400"
					>
						{loading ? "Retrying…" : "Try again"}
					</button>
				</div>
			) : loading && items.length === 0 && projects.length === 0 ? (
				<p className="px-4 py-8 text-center text-neutral-500 text-sm md:px-6">
					Loading…
				</p>
			) : projectsTab ? (
				<TrackerProjectsTab
					visibleProjects={visibleProjects}
					items={items}
					searchActive={searchActive}
					search={search}
					onNewProject={() => setProjectCreateOpen(true)}
				/>
			) : !searchActive && items.length === 0 ? (
				<div className="flex flex-col items-center px-4 py-16 text-center md:px-6">
					<ListTodo size={20} className="text-neutral-400" aria-hidden />
					<p className="mt-3 font-medium text-neutral-900 text-sm">
						Nothing tracked yet
					</p>
					<p className="mt-1 max-w-sm text-neutral-600 text-sm">
						Items live here whether or not they belong to a project. Create one
						to get started.
					</p>
					<button
						type="button"
						onClick={() => openCreate()}
						className="mt-4 inline-flex h-8 items-center gap-1.5 bg-ink pr-3 pl-2.5 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					>
						<Plus size={15} aria-hidden />
						Create your first item
					</button>
				</div>
			) : (
				<TrackerItemsList
					key={groupBy}
					groups={groups}
					groupBy={groupBy}
					itemCount={filteredItems.length}
					searchQuery={search.trim()}
					sessionCreatedStatusIds={sessionCreatedStatusIds}
					collapsedKeys={collapsedKeys}
					onToggle={toggleSection}
					onCreateInGroup={openCreate}
					statuses={statuses}
					priorities={priorities}
					projects={projects}
					members={members}
					labels={labels}
					labelsLoadState={labelsLoadState}
					membersLoadState={membersLoadState}
					onStatusChange={changeStatus}
					onDateChange={changeDate}
					onPriorityChange={changePriority}
					onProjectChange={changeProject}
					onPhaseChange={changePhase}
					onAssigneeToggle={changeAssignee}
					onLabelToggle={changeLabel}
				/>
			)}

			{createOpen && (
				<TrackerCreateModal
					workspaceId={activeWorkspaceId}
					statuses={statuses}
					priorities={priorities}
					defaultStatusId={createDefaults.statusId}
					defaultProjectId={createDefaults.projectId}
					onClose={() => setCreateOpen(false)}
					onCreated={() => void loadData()}
				/>
			)}

			{projectCreateOpen && (
				<TrackerProjectCreateModal
					workspaceId={activeWorkspaceId}
					onClose={() => setProjectCreateOpen(false)}
					onCreated={() => void loadData()}
				/>
			)}
		</div>
	);
}
