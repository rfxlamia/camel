import {
	type DragEndEvent,
	type DragOverEvent,
	type DragStartEvent,
	KeyboardSensor,
	PointerSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { useCallback, useRef, useState } from "react";
import { ApiError, api } from "../../api";
import type { useShowToast } from "../../shared/ToastContext";
import { followUpWorkItem } from "../../shared/workItemMutations";
import type { Card, Column } from "../../types";
import type { useBoard } from "./BoardContext";
import { moveCardToColumn, revertCardMove } from "./boardColumnMoves";
import { deleteRefusal, moveErrorToast } from "./boardErrors";
import {
	cardIdFrom,
	cardKeyboardDragCodes,
	columnIdFrom,
	findColumnOfCard,
} from "./boardPageUtils";
import { hasSubtaskCards } from "./columnTasks";
import { findCard } from "./guestCards";
import { dropGuest } from "./guestDrop";
export function useBoardDragInteractions({
	activeWorkspaceId,
	board,
	showToast,
}: {
	activeWorkspaceId: number | null;
	board: ReturnType<typeof useBoard>;
	showToast: ReturnType<typeof useShowToast>;
}) {
	const { columns, setColumns, refresh, cancelScheduledRefresh, deleteCard } =
		board;
	const { guests, guestColumns } = board;
	const [activeCard, setActiveCard] = useState<Card | null>(null);
	const snapshotRef = useRef<Column[] | null>(null);
	const inFlightColumnRef = useRef<Set<number>>(new Set());
	const queuedColumnRef = useRef<Map<number, number>>(new Map());
	const columnsRef = useRef<Column[] | null>(columns);
	columnsRef.current = columns;
	const applyColumns = useCallback(
		(updater: (cols: Column[]) => Column[]) => {
			setColumns((cols) => {
				if (!cols) return cols;
				const next = updater(cols);
				columnsRef.current = next;
				return next;
			});
		},
		[setColumns],
	);
	const changeColumn = useCallback(
		async (card: Card, toColumnId: number) => {
			const currentColumns = columnsRef.current;
			if (
				!currentColumns ||
				activeWorkspaceId === null ||
				toColumnId === card.columnId
			) {
				return;
			}
			const targetCol = currentColumns.find((col) => col.id === toColumnId);
			if (!targetCol) return;
			const sourceCol = findColumnOfCard(currentColumns, card.id);
			if (!sourceCol) return;
			if (inFlightColumnRef.current.has(card.id)) {
				queuedColumnRef.current.set(card.id, toColumnId);
				return;
			}
			inFlightColumnRef.current.add(card.id);
			const restore = {
				columnId: card.columnId,
				index: sourceCol.cards.findIndex((c) => c.id === card.id),
				card,
			};
			const insertAt = targetCol.cards.filter((c) => c.id !== card.id).length;
			applyColumns((cols) =>
				moveCardToColumn(cols, card.id, toColumnId, insertAt),
			);
			try {
				cancelScheduledRefresh();
				const updated = await api.moveCard(activeWorkspaceId, card.id, {
					toColumnId,
					index: insertAt,
					version: card.version,
					...(hasSubtaskCards(currentColumns) && { withSubtasks: true }),
				});
				followUpWorkItem(activeWorkspaceId, card, updated);
				applyColumns((cols) =>
					cols.map((col) => ({
						...col,
						cards: col.cards.map((c) => (c.id === card.id ? updated : c)),
					})),
				);
				await refresh();
			} catch (err) {
				applyColumns((cols) => revertCardMove(cols, card.id, restore));
				showToast(...moveErrorToast(err));
				if (err instanceof ApiError && err.code === "version_conflict")
					queuedColumnRef.current.delete(card.id);
				// The reverted cards can predate a change of the Subtask setting.
				await refresh();
			} finally {
				inFlightColumnRef.current.delete(card.id);
				const queued = queuedColumnRef.current.get(card.id);
				if (queued !== undefined) {
					queuedColumnRef.current.delete(card.id);
					const latest = columnsRef.current;
					const liveCard =
						latest?.flatMap((col) => col.cards).find((c) => c.id === card.id) ??
						card;
					void changeColumn(liveCard, queued);
				}
			}
		},
		[
			activeWorkspaceId,
			applyColumns,
			cancelScheduledRefresh,
			refresh,
			showToast,
		],
	);
	const sensors = useSensors(
		useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
			keyboardCodes: cardKeyboardDragCodes,
		}),
	);
	const onDragStart = (event: DragStartEvent) => {
		if (!columns) return;
		const cardId = cardIdFrom(event.active.id);
		// A guest changes no column state, and putting a snapshot back could
		// undo a refresh that arrived during the drag.
		snapshotRef.current = guests?.some((guest) => guest.id === cardId)
			? null
			: structuredClone(columns);
		if (cardId === null) return;
		setActiveCard(findCard(columns, guests, cardId) ?? null);
	};
	const onDragOver = (event: DragOverEvent) => {
		const { active, over } = event;
		if (!over || !columns) return;
		const cardId = cardIdFrom(active.id);
		if (cardId === null) return;
		const sourceCol = findColumnOfCard(columns, cardId);
		const targetColId =
			columnIdFrom(over.id) ??
			findColumnOfCard(columns, cardIdFrom(over.id) ?? -1)?.id;
		if (!sourceCol || targetColId === undefined || sourceCol.id === targetColId)
			return;
		setColumns((cols) => {
			if (!cols) return cols;
			const overCardId = cardIdFrom(over.id);
			const targetCards =
				cols
					.find((col) => col.id === targetColId)
					?.cards.filter((c) => c.id !== cardId) ?? [];
			const overIndex =
				overCardId === null
					? targetCards.length
					: targetCards.findIndex((c) => c.id === overCardId);
			const insertAt = overIndex === -1 ? targetCards.length : overIndex;
			return moveCardToColumn(cols, cardId, targetColId, insertAt);
		});
	};
	const revert = useCallback(() => {
		if (snapshotRef.current) setColumns(snapshotRef.current);
		snapshotRef.current = null;
	}, [setColumns]);
	const onDragEnd = async (event: DragEndEvent) => {
		setActiveCard(null);
		const { active, over } = event;
		if (!columns) return;
		const cardId = cardIdFrom(active.id);
		if (cardId === null || !over) {
			revert();
			return;
		}
		if (over.id === "trash") {
			setColumns((cols) =>
				cols
					? cols.map((c) => ({
							...c,
							cards: c.cards.filter((card) => card.id !== cardId),
						}))
					: cols,
			);
			try {
				cancelScheduledRefresh();
				await deleteCard(cardId);
				snapshotRef.current = null;
			} catch (err) {
				revert();
				const refusal = deleteRefusal(err);
				showToast(
					refusal ??
						"Couldn't delete the card. Check your connection and try again.",
					refusal ? "warning" : "error",
				);
				await refresh();
			}
			return;
		}
		const guest = guests?.find((card) => card.id === cardId);
		if (guest) {
			const target = columns.find((c) => c.id === columnIdFrom(over.id));
			if (!target || activeWorkspaceId === null) return;
			await dropGuest({
				card: guest,
				target,
				guests: guests ?? [],
				guestColumns: guestColumns ?? [],
				workspaceId: activeWorkspaceId,
				showToast,
				beforeMove: cancelScheduledRefresh,
				refresh,
			});
			return;
		}
		const col = findColumnOfCard(columns, cardId);
		if (!col) {
			revert();
			return;
		}
		let index = col.cards.findIndex((c) => c.id === cardId);
		const overCardId = cardIdFrom(over.id);
		if (overCardId !== null && overCardId !== cardId) {
			const overCol = findColumnOfCard(columns, overCardId);
			if (overCol && overCol.id === col.id) {
				const from = index;
				const to = overCol.cards.findIndex((c) => c.id === overCardId);
				if (from !== to) {
					index = to;
					setColumns(
						columns.map((c) =>
							c.id === col.id
								? { ...c, cards: arrayMove(c.cards, from, to) }
								: c,
						),
					);
				}
			}
		}
		const before = snapshotRef.current;
		const movedAcross =
			before && findColumnOfCard(before, cardId)?.id !== col.id;
		const reordered =
			index !==
			before
				?.find((c) => c.id === col.id)
				?.cards.findIndex((c) => c.id === cardId);
		if (!movedAcross && !reordered) {
			snapshotRef.current = null;
			return;
		}
		const cardBefore = before
			?.flatMap((c) => c.cards)
			.find((c) => c.id === cardId);
		if (activeWorkspaceId === null) {
			revert();
			return;
		}
		try {
			cancelScheduledRefresh();
			const moved = await api.moveCard(activeWorkspaceId, cardId, {
				toColumnId: col.id,
				index,
				version: cardBefore?.version,
				...(hasSubtaskCards(columns) && { withSubtasks: true }),
			});
			followUpWorkItem(activeWorkspaceId, cardBefore, moved);
			snapshotRef.current = null;
			await refresh();
		} catch (err) {
			revert();
			showToast(...moveErrorToast(err));
			await refresh();
		}
	};
	return {
		activeCard,
		changeColumn,
		onDragEnd,
		onDragOver,
		onDragStart,
		revert,
		sensors,
		setActiveCard,
	};
}
