// #409, #413: what a sprint's log says about each Task, pure. The history, the
// trends and the burndown read it the same way.
import type { EstimateFigures } from "../../lib/work-item-estimates.js";

export type SprintEventKind =
	| "in_scope"
	| "added"
	| "removed"
	| "completed"
	| "reopened"
	| "canceled"
	| "moved_on"
	| "closed"
	| "estimated";

export type SprintOutcome = "completed" | "canceled" | "removed" | "moved_on";

/** The last row of a Task decides; one that stayed ends as its last status. */
export function outcomeOf(
	rows: readonly { kind: SprintEventKind }[],
): SprintOutcome {
	const last = rows[rows.length - 1].kind;
	if (last === "removed" || last === "moved_on") return last;
	const kinds = rows.map((row) => row.kind);
	return kinds.lastIndexOf("canceled") > kinds.lastIndexOf("completed")
		? "canceled"
		: "completed";
}

/** The estimate a row records, if it records one. */
export function rowEstimate({
	kind,
	minutes,
	missing,
}: {
	kind: SprintEventKind;
	minutes: number | null;
	missing: number | null;
}): EstimateFigures | null {
	if (missing !== null) return { minutes, missing };
	const joins = kind === "in_scope" || kind === "added";
	return joins ? { minutes: null, missing: 1 } : null;
}
