import { CloudOff } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useShowToast } from "../../shared/ToastContext";
import { partitionTrackerSearch } from "../../shared/trackerSearch";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { useBoard } from "../board";
import { ArchivedProjects } from "./ArchivedProjects";
import TrackerListToolbar from "./TrackerListToolbar";
import TrackerProjectCreateModal from "./TrackerProjectCreateModal";
import TrackerProjectPresetDialog from "./TrackerProjectPresetDialog";
import TrackerProjectsTab from "./TrackerProjectsTab";
import type { RevealTrackerGroup } from "./trackerItemChanges";
import type { TrackerProject } from "./trackerTypes";
import { useArchivedProjects } from "./useArchivedProjects";
import { useTrackerListData } from "./useTrackerListData";

/** Projects has no collapsible groups, so there is nothing to reveal. */
const noRevealGroup: RevealTrackerGroup = () => {
	// Intentionally empty.
};

/** Remount per workspace so no project or pending load crosses over. */
export default function ProjectsPage() {
	const { activeWorkspaceId } = useWorkspace();
	return <ProjectsPageContent key={activeWorkspaceId ?? "none"} />;
}

/**
 * Projects as their own surface, a sibling of Tracker rather than a tab in it.
 * Items are still loaded: card progress and search both read them.
 */
function ProjectsPageContent() {
	const { activeWorkspaceId } = useWorkspace();
	const {
		subscribeTrackerEvents,
		subscribeCardEvents,
		registerRefreshTrackerList,
		connectionRevision,
	} = useBoard();
	const showToast = useShowToast();
	const navigate = useNavigate();
	const [search, setSearch] = useState("");
	const [createOpen, setCreateOpen] = useState(false);
	const [newProject, setNewProject] = useState<TrackerProject | null>(null);
	const createButtonRef = useRef<HTMLButtonElement>(null);

	const { items, projects, loading, loadFailed, loadData } = useTrackerListData(
		{
			workspaceId: activeWorkspaceId,
			showToast,
			subscribeTrackerEvents,
			subscribeCardEvents,
			registerRefreshTrackerList,
			revealGroup: noRevealGroup,
		},
	);

	const [showArchived, setShowArchived] = useState(false);
	const archived = useArchivedProjects({
		workspaceId: activeWorkspaceId,
		shown: showArchived,
		subscribeTrackerEvents,
		connectionRevision,
	});
	const visibleArchived = useMemo(
		() => partitionTrackerSearch([], archived.projects ?? [], search),
		[archived.projects, search],
	).visibleProjects;

	const { visibleProjects, searchActive } = useMemo(
		() => partitionTrackerSearch(items, projects, search),
		[items, projects, search],
	);

	const openProject = (state?: { tour: true }) =>
		navigate(`/projects/${newProject?.id}`, { state });

	if (activeWorkspaceId === null) return null;

	const nothingLoaded = items.length === 0 && projects.length === 0;

	return (
		<div className="min-h-full">
			<TrackerListToolbar
				searchLabel="Search projects or items"
				noun="project"
				visibleCount={(showArchived ? visibleArchived : visibleProjects).length}
				search={search}
				onSearchChange={setSearch}
				filter={{
					label: "Archived",
					on: showArchived,
					onToggle: () => setShowArchived((on) => !on),
				}}
				createLabel="New project"
				onCreate={() => setCreateOpen(true)}
				createButtonRef={createButtonRef}
			/>

			{showArchived ? (
				<ArchivedProjects
					workspaceId={activeWorkspaceId}
					list={archived}
					visible={visibleArchived}
					search={search}
				/>
			) : loadFailed && nothingLoaded ? (
				<div className="flex flex-col items-center px-4 py-16 text-center md:px-6">
					<CloudOff size={20} className="text-neutral-400" aria-hidden />
					<p className="mt-3 font-medium text-neutral-900 text-sm">
						Couldn't load projects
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
			) : loading && nothingLoaded ? (
				<p className="px-4 py-8 text-center text-neutral-500 text-sm md:px-6">
					Loading…
				</p>
			) : (
				<TrackerProjectsTab
					visibleProjects={visibleProjects}
					items={items}
					searchActive={searchActive}
					search={search}
					onNewProject={() => setCreateOpen(true)}
				/>
			)}

			{createOpen && (
				<TrackerProjectCreateModal
					workspaceId={activeWorkspaceId}
					onClose={() => setCreateOpen(false)}
					onCreated={(project) => {
						void loadData();
						setNewProject(project);
					}}
				/>
			)}

			{newProject && (
				<TrackerProjectPresetDialog
					key={newProject.id}
					workspaceId={activeWorkspaceId}
					project={newProject}
					returnFocusRef={createButtonRef}
					onSaved={() => void loadData()}
					onOpen={() => openProject()}
					onTour={() => openProject({ tour: true })}
					onClose={() => setNewProject(null)}
				/>
			)}
		</div>
	);
}
