import { buttonSecondaryClass } from "../../shared/atomClasses";

export const trashRowButton = `${buttonSecondaryClass} shrink-0 aria-disabled:cursor-not-allowed aria-disabled:text-disabled any-pointer-coarse:min-h-11`;

/** Who deleted it, and when. */
export const deletedLine = (row: {
	deletedBy: string | null;
	deletedAt: string;
}) =>
	`${row.deletedBy ?? "Unknown"} · ${new Date(row.deletedAt).toLocaleString(
		"en-GB",
		{ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
	)}`;
