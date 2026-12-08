import { useEffect, useState, useSyncExternalStore } from "react";
import { NavLink } from "react-router";
import { api } from "../../api";
import { useBoard } from "../../features/board";
import { StarButton } from "../../features/starred";
import { type RollupResult, rollup } from "../../shared/trackerRollup";
import type { TrackerProject, WorkItem } from "../../types";

const PROJECT_DOT_COLORS = [
	"bg-cat-lavender-500",
	"bg-cat-sky-500",
	"bg-cat-butter-500",
	"bg-cat-mint-500",
	"bg-cat-peach-500",
	"bg-cat-rose-500",
];

const TRACKER_EVENTS = new Set([
	"tracker.project.created",
	"tracker.project.updated",
	"tracker.project.deleted",
	"tracker.created",
	"tracker.updated",
	"tracker.deleted",
]);
const CARD_EVENTS = new Set([
	"card.created",
	"card.updated",
	"card.moved",
	"card.deleted",
]);
const REFRESH_DELAY_MS = 150;
/** Longest a burst of events may postpone a refresh. */
const REFRESH_MAX_WAIT_MS = 1000;
/** Bounded backoff so a failed load recovers without waiting for an event. */
const RETRY_DELAYS_MS = [2000, 5000, 10000];

// Match the sidebar's lg breakpoint before requesting workspace-wide data.
const SIDEBAR_PROJECTS_MEDIA = "(min-width: 64rem)";

function subscribeToDesktop(onChange: () => void) {
	const media = window.matchMedia?.(SIDEBAR_PROJECTS_MEDIA);
	media?.addEventListener("change", onChange);
	return () => media?.removeEventListener("change", onChange);
}

function isDesktop() {
	return window.matchMedia?.(SIDEBAR_PROJECTS_MEDIA).matches ?? false;
}

interface ProjectSummary {
	project: TrackerProject;
	progress: RollupResult;
}

function summarizeProjects(projects: TrackerProject[], items: WorkItem[]) {
	const itemsByProject = new Map<number, WorkItem[]>();
	for (const item of items) {
		if (item.projectId == null) continue;
		const projectItems = itemsByProject.get(item.projectId);
		if (projectItems) projectItems.push(item);
		else itemsByProject.set(item.projectId, [item]);
	}
	return projects.map((project) => ({
		project,
		progress: rollup(itemsByProject.get(project.id) ?? []),
	}));
}

function SidebarProjectRows({ workspaceId }: { workspaceId: number }) {
	const { subscribeCardEvents, subscribeTrackerEvents, connectionRevision } =
		useBoard();
	const [rows, setRows] = useState<ProjectSummary[]>([]);

	useEffect(() => {
		let latestRequest = 0;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let burstStartedAt = 0;
		let retryTimer: ReturnType<typeof setTimeout> | undefined;
		let retries = 0;

		async function load() {
			const request = ++latestRequest;
			try {
				const [projects, items] = await Promise.all([
					api.listTrackerProjects(workspaceId),
					api.listWorkItems(workspaceId),
				]);
				if (request === latestRequest) {
					setRows(summarizeProjects(projects, items));
					retries = 0;
				}
			} catch {
				// Keep the last successful snapshot; retry a few times with backoff.
				if (request !== latestRequest || retries >= RETRY_DELAYS_MS.length)
					return;
				clearTimeout(retryTimer);
				retryTimer = setTimeout(() => void load(), RETRY_DELAYS_MS[retries++]);
			}
		}

		// Coalesce bursts, but never let a steady stream postpone the refresh
		// past REFRESH_MAX_WAIT_MS.
		function scheduleRefresh() {
			const now = Date.now();
			if (timer === undefined) burstStartedAt = now;
			else if (now - burstStartedAt >= REFRESH_MAX_WAIT_MS) return;
			clearTimeout(timer);
			timer = setTimeout(() => {
				timer = undefined;
				void load();
			}, REFRESH_DELAY_MS);
		}

		const unsubscribeTracker = subscribeTrackerEvents(({ type }) => {
			if (TRACKER_EVENTS.has(type)) scheduleRefresh();
		});
		const unsubscribeCard = subscribeCardEvents(({ type }) => {
			if (CARD_EVENTS.has(type)) scheduleRefresh();
		});

		if (connectionRevision === 0) void load();
		else scheduleRefresh();

		return () => {
			latestRequest++;
			clearTimeout(timer);
			clearTimeout(retryTimer);
			unsubscribeTracker();
			unsubscribeCard();
		};
	}, [
		workspaceId,
		subscribeTrackerEvents,
		subscribeCardEvents,
		connectionRevision,
	]);

	if (rows.length === 0) return null;

	return (
		<section aria-labelledby="sidebar-projects-heading" className="mt-4">
			<h2
				id="sidebar-projects-heading"
				className="px-2.5 pb-1 text-xs font-semibold text-neutral-600"
			>
				Projects
			</h2>
			<ul className="space-y-0.5">
				{rows.map(({ project, progress }) => {
					const percent =
						progress.kind === "percent"
							? Math.round(progress.ratio * 100)
							: null;
					const openCount =
						progress.kind === "percent"
							? progress.total - progress.completed
							: 0;
					const dotColor =
						PROJECT_DOT_COLORS[project.id % PROJECT_DOT_COLORS.length];

					return (
						<li key={project.id} className="flex items-start">
							<NavLink
								to={`/tracker/p/${project.id}`}
								className="min-w-0 flex-1 block rounded-md px-2.5 py-2 text-neutral-700 hover:bg-neutral-900/5 aria-[current=page]:bg-neutral-900/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600"
							>
								<div className="flex items-center gap-2">
									<span
										aria-hidden
										className={`size-2 shrink-0 rounded-full ${dotColor}`}
									/>
									<span className="min-w-0 flex-1 truncate text-sm font-medium">
										{project.name}
									</span>
									{percent !== null && (
										<span className="shrink-0 text-xs tabular-nums">
											{percent}%
										</span>
									)}
								</div>
								<div className="mt-1 flex items-center gap-2 pl-4">
									<span className="shrink-0 text-xs text-neutral-600 tabular-nums">
										{openCount} open
									</span>
									{percent !== null && (
										<div
											role="progressbar"
											aria-label="Completion"
											aria-valuenow={percent}
											className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-neutral-900/5"
										>
											<div
												className="h-full rounded-full bg-ink"
												style={{ width: `${percent}%` }}
											/>
										</div>
									)}
								</div>
							</NavLink>
							<StarButton
								kind="project"
								targetId={project.id}
								label={`project ${project.name}`}
							/>
						</li>
					);
				})}
			</ul>
		</section>
	);
}

export function SidebarProjects({ workspaceId }: { workspaceId: number }) {
	const desktop = useSyncExternalStore(
		subscribeToDesktop,
		isDesktop,
		() => false,
	);
	return desktop ? (
		<SidebarProjectRows key={workspaceId} workspaceId={workspaceId} />
	) : null;
}
