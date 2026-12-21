import { useMemo, useState } from "react";
import {
	type PickerOption,
	TrackerPropertyPicker,
} from "../../shared/TrackerPropertyPicker";
import { useCardEditingLease } from "../../shared/useCardEditingLease";
import type { Card, Column } from "../../types";
import { columnColorPreviewStyle } from "./columnColorUtils";

export function ColumnDot({
	color,
	size = 10,
}: {
	color: string | null;
	size?: number;
}) {
	return (
		<span
			className="shrink-0 rounded-full border border-neutral-300/60"
			style={{ width: size, height: size, ...columnColorPreviewStyle(color) }}
			aria-hidden
		/>
	);
}

export function ListColumnPicker({
	card,
	columns,
	currentColumn,
	onColumnChange,
	open,
	onOpenChange,
}: {
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	card: Card;
	columns: readonly Column[];
	currentColumn: Column;
	onColumnChange: (card: Card, toColumnId: number) => void;
}) {
	const [local, setLocal] = useState(false);
	const menuOpen = open ?? local;
	const setMenuOpen = onOpenChange ?? setLocal;
	useCardEditingLease(card.id, menuOpen);
	const columnOptions: PickerOption[] = useMemo(
		() =>
			[...columns]
				.sort((a, b) => a.position - b.position)
				.map((column) => ({
					id: String(column.id),
					label: column.title,
					icon: <ColumnDot color={column.color} />,
					selected: column.id === card.columnId,
				})),
		[columns, card.columnId],
	);

	return (
		<TrackerPropertyPicker
			variant={onOpenChange ? "chip" : "inline"}
			inFlow={!!onOpenChange}
			size="row"
			value={
				onOpenChange ? "Move to column · " + currentColumn.title : undefined
			}
			triggerLabel={
				onOpenChange
					? "Change column for " + card.title
					: `${currentColumn.title}, ${card.title}`
			}
			placeholder="Column"
			searchPlaceholder="Change column…"
			icon={<ColumnDot color={currentColumn.color} size={12} />}
			options={columnOptions}
			open={menuOpen}
			onOpenChange={setMenuOpen}
			onSelect={(id) => {
				const toColumnId = Number(id);
				if (toColumnId === card.columnId) return;
				onColumnChange(card, toColumnId);
			}}
		/>
	);
}
