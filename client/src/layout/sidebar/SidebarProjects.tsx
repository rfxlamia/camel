import { ChevronDown } from "lucide-react";
import {
	type ReactNode,
	useEffect,
	useId,
	useState,
	useSyncExternalStore,
} from "react";
import { Link, NavLink, useLocation } from "react-router";
import { StarButton } from "../../features/starred";
import { getTrackerPalette } from "../../shared/trackerPalette";
import {
	type ProjectSummary,
	useSidebarProjectRows,
	visibleProjectRows,
} from "./sidebarProjectRows";

// Match the sidebar's lg breakpoint before requesting workspace-wide data.
const SIDEBAR_PROJECTS_MEDIA = "(min-width: 64rem)";
const EXPANDED_STORAGE_KEY = "camel.sidebar.projectsExpanded";
/** Rows shown before the list hands off to the Projects page. */
const SIDEBAR_PROJECT_LIMIT = 8;

function subscribeToDesktop(onChange: () => void) {
	const media = window.matchMedia?.(SIDEBAR_PROJECTS_MEDIA);
	media?.addEventListener("change", onChange);
	return () => media?.removeEventListener("change", onChange);
}

function isDesktop() {
	return window.matchMedia?.(SIDEBAR_PROJECTS_MEDIA).matches ?? false;
}

function readExpanded(): boolean {
	try {
		return localStorage.getItem(EXPANDED_STORAGE_KEY) !== "false";
	} catch {
		return true;
	}
}

function writeExpanded(expanded: boolean) {
	try {
		localStorage.setItem(EXPANDED_STORAGE_KEY, String(expanded));
	} catch {
		// Storage unavailable (private mode): the toggle still works this session.
	}
}

function activeProjectId(pathname: string): number | null {
	const match = /^\/projects\/(\d+)(?:\/|$)/.exec(pathname);
	return match ? Number(match[1]) : null;
}

interface SidebarProjectsProps {
	workspaceId: number;
	/** The Projects nav link; rendered as-is, with the project list under it. */
	children: ReactNode;
}

/**
 * The Projects nav item as a disclosure: the link opens the Projects page, the
 * chevron beside it shows or hides the workspace's projects underneath.
 */
export function SidebarProjects({
	workspaceId,
	children,
}: SidebarProjectsProps) {
	const desktop = useSyncExternalStore(
		subscribeToDesktop,
		isDesktop,
		() => false,
	);
	const activeId = activeProjectId(useLocation().pathname);
	// Seed open on a project page so it never flashes closed first.
	const [expanded, setExpanded] = useState(
		() => readExpanded() || activeId !== null,
	);

	// Entering a project opens the list so the current project is visible. This
	// is not persisted: the stored preference is only what the user chose, and
	// the user can still collapse the list while on the project.
	useEffect(() => {
		if (activeId !== null) setExpanded(true);
	}, [activeId]);

	const toggle = () => {
		writeExpanded(!expanded);
		setExpanded(!expanded);
	};

	if (!desktop) return <>{children}</>;
	return (
		<SidebarProjectsDisclosure
			key={workspaceId}
			workspaceId={workspaceId}
			activeId={activeId}
			expanded={expanded}
			onToggle={toggle}
		>
			{children}
		</SidebarProjectsDisclosure>
	);
}

interface DisclosureProps {
	workspaceId: number;
	activeId: number | null;
	expanded: boolean;
	onToggle: () => void;
	children: ReactNode;
}

function SidebarProjectsDisclosure({
	workspaceId,
	activeId,
	expanded,
	onToggle,
	children,
}: DisclosureProps) {
	const rows = useSidebarProjectRows(workspaceId);
	const listId = useId();

	if (rows.length === 0) return <>{children}</>;

	return (
		<div>
			<div className="flex items-center gap-0.5">
				<div className="min-w-0 flex-1">{children}</div>
				<button
					type="button"
					onClick={onToggle}
					aria-expanded={expanded}
					aria-controls={expanded ? listId : undefined}
					aria-label={expanded ? "Hide projects" : "Show projects"}
					title={expanded ? "Hide projects" : "Show projects"}
					className="grid size-7 shrink-0 place-items-center rounded-md text-neutral-600 hover:bg-neutral-900/5 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					<ChevronDown
						size={16}
						aria-hidden
						className={`transition-transform duration-150 ease-out motion-reduce:transition-none ${
							expanded ? "" : "-rotate-90"
						}`}
					/>
				</button>
			</div>
			{expanded && <ProjectList id={listId} rows={rows} activeId={activeId} />}
		</div>
	);
}

function ProjectList({
	id,
	rows,
	activeId,
}: {
	id: string;
	rows: ProjectSummary[];
	activeId: number | null;
}) {
	const visible = visibleProjectRows(rows, activeId, SIDEBAR_PROJECT_LIMIT);

	return (
		<div
			id={id}
			className="mt-0.5 mb-1 ml-4 border-neutral-900/10 border-l pl-1.5"
		>
			<ul aria-label="Projects" className="space-y-0.5">
				{visible.map(({ project, progress }) => {
					const percent =
						progress.kind === "percent"
							? Math.round(progress.ratio * 100)
							: null;
					const openCount =
						progress.kind === "percent"
							? progress.total - progress.completed
							: 0;
					const { dot } = getTrackerPalette(project.id);

					return (
						<li key={project.id} className="group flex items-start">
							<NavLink
								to={`/projects/${project.id}`}
								className="min-w-0 flex-1 block rounded-md px-2.5 py-2 text-neutral-700 hover:bg-neutral-900/5 aria-[current=page]:bg-neutral-900/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600"
							>
								<div className="flex items-center gap-2">
									<span
										aria-hidden
										className={`size-2 shrink-0 rounded-full ${dot}`}
									/>
									<span className="min-w-0 flex-1 truncate text-sm font-medium">
										{project.name}
									</span>
									{openCount > 0 && (
										<span className="shrink-0 text-xs text-neutral-600 tabular-nums">
											{openCount} open
										</span>
									)}
								</div>
								{percent !== null && (
									<div
										role="progressbar"
										aria-label="Completion"
										aria-valuenow={percent}
										className="mt-1.5 ml-4 h-1 overflow-hidden rounded-full bg-neutral-900/5"
									>
										<div
											className="h-full rounded-full bg-ink"
											style={{ width: `${percent}%` }}
										/>
									</div>
								)}
							</NavLink>
							<div className="mt-1 shrink-0">
								<StarButton
									kind="project"
									targetId={project.id}
									label={`project ${project.name}`}
									revealOnHover
								/>
							</div>
						</li>
					);
				})}
			</ul>
			{rows.length > SIDEBAR_PROJECT_LIMIT && (
				<Link
					to="/projects"
					className="mt-0.5 block rounded-md px-2.5 py-1.5 font-medium text-neutral-600 text-xs hover:bg-neutral-900/5 hover:text-neutral-900 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600"
				>
					View all {rows.length} projects
				</Link>
			)}
		</div>
	);
}
