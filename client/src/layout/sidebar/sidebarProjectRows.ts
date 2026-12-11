import { useEffect, useState } from "react";
import { api } from "../../api";
import { useBoard } from "../../features/board";
import { type RollupResult, rollup } from "../../shared/trackerRollup";
import type { TrackerProject, WorkItem } from "../../types";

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

export interface ProjectSummary {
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

/**
 * The first `limit` rows, plus the active project when it sits past the cut, so
 * the page you are on is always findable in the sidebar.
 */
export function visibleProjectRows<T extends { project: { id: number } }>(
	rows: T[],
	activeId: number | null,
	limit: number,
): T[] {
	const head = rows.slice(0, limit);
	if (activeId === null || head.some((row) => row.project.id === activeId))
		return head;
	const active = rows.find((row) => row.project.id === activeId);
	return active ? [...head, active] : head;
}

/** Loads project rollups for the sidebar and keeps them fresh on live events. */
export function useSidebarProjectRows(workspaceId: number): ProjectSummary[] {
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

	return rows;
}
