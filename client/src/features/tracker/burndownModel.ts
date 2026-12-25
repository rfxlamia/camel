// #413: how a burndown's days read in the chart and the table.
import { formatDateRange } from "../../shared/trackerUtils";
import { formatMinutes } from "./estimateTime";
import type { SprintBurndown } from "./trackerSprintApi";

export type BurndownUnit = SprintBurndown["unit"];

/** A calendar day in words, without a time zone shifting it. */
export const dayLabel = (date: string) => formatDateRange(date, date) ?? date;

export const figure = (value: number, unit: BurndownUnit) =>
	unit === "time" ? formatMinutes(value) : String(value);

/** A change that can go down as well as up. */
export function signedFigure(value: number, unit: BurndownUnit): string {
	const sign = value > 0 ? "+" : value < 0 ? "-" : "";
	return `${sign}${figure(Math.abs(value), unit)}`;
}

export type BurndownPoint = {
	label: string;
	remaining: number;
	completed: number;
	/** Added, reopened and estimated higher. */
	added: number;
	/** Removed, canceled and estimated lower, below zero. */
	takenOut: number;
};

/** The chart's series: Tasks, or hours. */
export function burndownPoints(data: SprintBurndown): BurndownPoint[] {
	const time = data.unit === "time";
	const plot = (value: number) =>
		time ? Math.round((value / 60) * 100) / 100 : value;
	const start = time ? (data.start.minutes ?? 0) : data.start.remaining;
	return [
		{
			label: "Start",
			remaining: plot(start),
			completed: 0,
			added: 0,
			takenOut: 0,
		},
		...data.days.map((day) => {
			const moved = (time && day.minutes) || day.tasks;
			const taken =
				moved.removed + moved.canceled + Math.max(0, -moved.reestimated);
			return {
				label: dayLabel(day.date),
				remaining: plot(moved.remaining),
				completed: plot(moved.completed),
				added: plot(
					moved.added + moved.reopened + Math.max(0, moved.reestimated),
				),
				takenOut: taken === 0 ? 0 : -plot(taken),
			};
		}),
	];
}
