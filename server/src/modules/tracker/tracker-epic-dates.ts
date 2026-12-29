// #633: an Epic's start and target date, kept in `cards.start_date` and `end_date`.
import { sql } from "kysely";
import { formatDate } from "./tracker-phase-serialize.js";

export type DatePlan =
	| { kind: "invalid"; error: string; fieldErrors: Record<string, string> }
	| {
			kind: "ok";
			/** Names for the activity event. */
			changed: string[];
			/** Columns to write; empty when no date changes. */
			set: Record<string, unknown>;
	  };

/**
 * Merges the dates sent with the stored ones. They are compared as YYYY-MM-DD
 * text: a DATE reads back as local midnight, so a Date would drift.
 */
export function planDates(
	stored: { start_date: Date | string | null; end_date: Date | string | null },
	input: { startDate?: string | null; targetDate?: string | null },
): DatePlan {
	const currentStart = formatDate(stored.start_date);
	const currentTarget = formatDate(stored.end_date);
	const startDate =
		input.startDate === undefined ? currentStart : input.startDate;
	const targetDate =
		input.targetDate === undefined ? currentTarget : input.targetDate;
	// Dates stored inverted (a converted Task may have them) must not block
	// other edits; only a request that sets a date is checked.
	const sent = input.startDate !== undefined || input.targetDate !== undefined;
	if (sent && startDate && targetDate && startDate > targetDate) {
		const error = "Start date must be on or before the target date.";
		return {
			kind: "invalid",
			error,
			fieldErrors: { startDate: error, targetDate: error },
		};
	}
	const changed: string[] = [];
	const set: Record<string, unknown> = {};
	if (startDate !== currentStart) {
		changed.push("startDate");
		set.start_date = startDate === null ? null : sql`${startDate}::date`;
	}
	if (targetDate !== currentTarget) {
		changed.push("targetDate");
		set.end_date = targetDate === null ? null : sql`${targetDate}::date`;
	}
	return { kind: "ok", changed, set };
}
