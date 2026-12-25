import type { WorkItem } from "./trackerTypes";

// Keep in sync with server/src/core/position.ts POSITION_GAP.
export const POSITION_GAP = 1024;

function collapseStorageKey(projectId: number): string {
	return `tracker:phase-collapse:${projectId}`;
}

export function readCollapsedPhases(projectId: number): Set<string> {
	try {
		const raw = sessionStorage.getItem(collapseStorageKey(projectId));
		if (!raw) return new Set();
		const parsed = JSON.parse(raw) as unknown;
		if (!Array.isArray(parsed)) return new Set();
		return new Set(parsed.filter((v): v is string => typeof v === "string"));
	} catch {
		return new Set();
	}
}

export function writeCollapsedPhases(
	projectId: number,
	collapsed: Set<string>,
): void {
	try {
		sessionStorage.setItem(
			collapseStorageKey(projectId),
			JSON.stringify([...collapsed]),
		);
	} catch {
		// sessionStorage may be unavailable or full
	}
}

export function sortByPosition(items: WorkItem[]): WorkItem[] {
	return [...items].sort(
		(a, b) =>
			(a.position ?? Number.POSITIVE_INFINITY) -
				(b.position ?? Number.POSITIVE_INFINITY) || a.id - b.id,
	);
}

export function reorderNeighborBody(
	reordered: WorkItem[],
	newIndex: number,
): { beforeKey?: string; afterKey?: string } {
	if (newIndex === 0) {
		return { afterKey: reordered[1].key };
	}
	return { beforeKey: reordered[newIndex - 1].key };
}

export function optimisticReorderPosition(
	reordered: WorkItem[],
	newIndex: number,
): number {
	const beforePos =
		newIndex > 0 ? (reordered[newIndex - 1].position ?? null) : null;
	const afterPos =
		newIndex < reordered.length - 1
			? (reordered[newIndex + 1].position ?? null)
			: null;
	if (beforePos === null && afterPos === null) return POSITION_GAP;
	if (beforePos === null) return (afterPos as number) - POSITION_GAP;
	if (afterPos === null) return beforePos + POSITION_GAP;
	return (beforePos + afterPos) / 2;
}

/** The items of each phase in position order; `null` holds those without one. */
export function groupByPhase(
	items: WorkItem[],
): Map<number | null, WorkItem[]> {
	const map = new Map<number | null, WorkItem[]>();
	for (const item of items) {
		const key = item.phaseId ?? null;
		const bucket = map.get(key);
		if (bucket) bucket.push(item);
		else map.set(key, [item]);
	}
	for (const [key, bucket] of map) map.set(key, sortByPosition(bucket));
	return map;
}
