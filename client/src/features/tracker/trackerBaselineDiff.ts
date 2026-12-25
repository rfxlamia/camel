// What differs between a baseline and the project now (#412). Dates are
// `YYYY-MM-DD` strings throughout, so no time zone can change a day count.
import { dayDiff } from "../../shared/gantt/ganttDates";
import { isCanceled } from "../../shared/trackerRollup";
import type { BaselineDetail } from "./trackerBaselineApi";
import { itemDates } from "./trackerTimelineModel";
import type { TrackerPhase, WorkItem } from "./trackerTypes";

export type BaselineDates = { start: string | null; end: string | null };

export type BaselineRow = {
	/** Phase and Task ids are separate sequences. */
	kind: "phase" | "task";
	id: number;
	label: string;
	/** Null on added work. */
	planned: BaselineDates | null;
	/** Null on removed work. */
	current: BaselineDates | null;
	/** Whole days later than planned; null when a side has no date. */
	startDays: number | null;
	endDays: number | null;
	/** Changes besides the dates. */
	notes: string[];
};

export type BaselineDiff = {
	changed: BaselineRow[];
	added: BaselineRow[];
	removed: BaselineRow[];
};

type Entry = {
	kind: BaselineRow["kind"];
	id: number;
	label: string;
	dates: BaselineDates;
	/** Null on a phase. */
	task: { phaseId: number | null; canceled: boolean } | null;
};

const phaseEntry = (phase: {
	id: number;
	name: string;
	startDate: string | null;
	endDate: string | null;
}): Entry => ({
	kind: "phase",
	id: phase.id,
	label: phase.name,
	dates: { start: phase.startDate, end: phase.endDate },
	task: null,
});

function currentTask(item: WorkItem): Entry {
	const dates = itemDates(item);
	return {
		kind: "task",
		id: item.id,
		label: `${item.key} ${item.title}`,
		dates: { start: dates?.start ?? null, end: dates?.end ?? null },
		task: { phaseId: item.phaseId ?? null, canceled: isCanceled(item) },
	};
}

const keyOf = (entry: Entry) => `${entry.kind}-${entry.id}`;

const days = (from: string | null, to: string | null) =>
	from === null || to === null ? null : dayDiff(from, to);

const phaseName = (
	phases: { id: number; name: string }[],
	phaseId: number | null,
) =>
	phaseId === null
		? "No phase"
		: (phases.find(({ id }) => id === phaseId)?.name ?? "Unknown phase");

/**
 * Phases then Tasks, matched by id. A Task changed when its start, end, phase
 * or canceled state differs, a phase when its start or end does; a rename alone
 * is no change. `items` must be every Task of the project.
 */
export function compareBaseline(
	baseline: Pick<BaselineDetail, "phases" | "tasks">,
	phases: TrackerPhase[],
	items: WorkItem[],
): BaselineDiff {
	const saved: Entry[] = [
		...baseline.phases.map(phaseEntry),
		...baseline.tasks.map(
			(task): Entry => ({
				kind: "task",
				id: task.id,
				label: `${task.key} ${task.title}`,
				dates: { start: task.startDate, end: task.endDate },
				task,
			}),
		),
	];
	const now: Entry[] = [
		...[...phases].sort((a, b) => a.position - b.position).map(phaseEntry),
		...[...items].sort((a, b) => a.id - b.id).map(currentTask),
	];
	const savedByKey = new Map(saved.map((entry) => [keyOf(entry), entry]));
	const liveKeys = new Set(now.map(keyOf));
	const diff: BaselineDiff = { changed: [], added: [], removed: [] };
	const bare = { startDays: null, endDays: null, notes: [] };

	for (const entry of now) {
		const { kind, id, label } = entry;
		const before = savedByKey.get(keyOf(entry));
		if (!before) {
			diff.added.push({
				...bare,
				kind,
				id,
				label,
				planned: null,
				current: entry.dates,
			});
			continue;
		}
		const notes: string[] = [];
		if (before.task && entry.task) {
			if (before.task.phaseId !== entry.task.phaseId) {
				notes.push(
					`Phase: ${phaseName(baseline.phases, before.task.phaseId)} → ${phaseName(phases, entry.task.phaseId)}`,
				);
			}
			if (before.task.canceled !== entry.task.canceled) {
				notes.push(entry.task.canceled ? "Canceled" : "No longer canceled");
			}
		}
		const moved =
			before.dates.start !== entry.dates.start ||
			before.dates.end !== entry.dates.end;
		if (!moved && notes.length === 0) continue;
		diff.changed.push({
			kind,
			id,
			label,
			planned: before.dates,
			current: entry.dates,
			startDays: days(before.dates.start, entry.dates.start),
			endDays: days(before.dates.end, entry.dates.end),
			notes,
		});
	}
	for (const entry of saved) {
		if (liveKeys.has(keyOf(entry))) continue;
		const { kind, id, label, dates } = entry;
		diff.removed.push({
			...bare,
			kind,
			id,
			label,
			planned: dates,
			current: null,
		});
	}
	return diff;
}
