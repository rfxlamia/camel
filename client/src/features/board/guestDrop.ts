// #472 (R9): a guest card dropped on a workspace column of another category
// moves within its own workflow, to the column of that category.
import { api } from "../../api";
import type { useShowToast } from "../../shared/ToastContext";
import { followUpWorkItem } from "../../shared/workItemMutations";
import { askWorkItemPrompt } from "../../shared/workItemPrompts";
import type { Card, Column } from "../../types";
import { moveErrorToast } from "./boardErrors";
import type { GuestColumn } from "./boardTypes";
import { categoryOf, STATUS } from "./guestCards";

export async function dropGuest({
	card,
	target,
	guests,
	guestColumns,
	workspaceId,
	showToast,
	beforeMove,
	refresh,
}: {
	card: Card;
	/** The workspace column it was dropped on. */
	target: Column;
	/** Every guest, also those the filters hide: the index counts them. */
	guests: readonly Card[];
	guestColumns: readonly GuestColumn[];
	workspaceId: number;
	showToast: ReturnType<typeof useShowToast>;
	beforeMove: () => void;
	refresh: () => Promise<void>;
}) {
	const real = guestColumns.find((column) => column.id === card.columnId);
	if (!real || categoryOf(real) === categoryOf(target)) return;
	const fitting = guestColumns
		.filter(
			(column) =>
				column.projectId === real.projectId &&
				categoryOf(column) === categoryOf(target),
		)
		.sort((a, b) => a.position - b.position || a.id - b.id);
	if (fitting.length === 0) {
		showToast(
			`"${card.title}" stays: its project has no ${STATUS[categoryOf(target)]} column.`,
			"warning",
		);
		return;
	}
	let toColumnId = fitting[0].id;
	if (fitting.length > 1) {
		const answer = await askWorkItemPrompt({
			kind: "column",
			columns: fitting.map(({ id, title }) => ({ id, title })),
		});
		if (typeof answer !== "number") return;
		toColumnId = answer;
	}
	await moveGuest({
		card,
		toColumnId,
		guests,
		workspaceId,
		showToast,
		beforeMove,
		refresh,
	});
}

/** Moves a guest to the end of a column of its own workflow. */
export async function moveGuest({
	card,
	toColumnId,
	guests,
	workspaceId,
	showToast,
	beforeMove,
	refresh,
}: {
	card: Card;
	toColumnId: number;
	guests: readonly Card[];
	workspaceId: number;
	showToast: ReturnType<typeof useShowToast>;
	beforeMove: () => void;
	refresh: () => Promise<void>;
}) {
	try {
		beforeMove();
		const moved = await api.moveCard(workspaceId, card.id, {
			toColumnId,
			index: guests.filter((guest) => guest.columnId === toColumnId).length,
			version: card.version,
			...(guests.some((guest) => guest.parent) && { withSubtasks: true }),
		});
		followUpWorkItem(workspaceId, card, moved);
	} catch (err) {
		showToast(...moveErrorToast(err));
	}
	await refresh();
}
