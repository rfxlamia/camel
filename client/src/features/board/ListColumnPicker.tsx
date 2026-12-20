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
}: {
	card: Card;
	columns: readonly Column[];
	currentColumn: Column;
	onColumnChange: (card: Card, toColumnId: number) => void;
}) {
	const [menuOpen, setMenuOpen] = useState(false);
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
			variant="inline"
			triggerLabel={`${currentColumn.title}, ${card.title}`}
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
