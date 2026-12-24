import type { ComponentProps } from "react";
import type { Card, Column } from "../../types";
import { UnifiedListRow } from "../tracker";
import { ListColumnPicker } from "./ListColumnPicker";

/** One Task in the workspace List; a placed one can change its column. */
export function UnifiedBoardListRow({
	placement,
	columns,
	onColumnChange,
	...row
}: Omit<ComponentProps<typeof UnifiedListRow>, "columnPicker"> & {
	placement?: { card: Card; column: Column };
	columns: readonly Column[];
	onColumnChange?: (card: Card, columnId: number) => void;
}) {
	return (
		<li className="flex items-center gap-2">
			<UnifiedListRow
				{...row}
				columnPicker={
					placement &&
					placement.card.version >= row.item.version &&
					onColumnChange &&
					((open: boolean, onOpenChange: (open: boolean) => void) => (
						<ListColumnPicker
							card={placement.card}
							currentColumn={placement.column}
							columns={columns}
							onColumnChange={onColumnChange}
							open={open}
							onOpenChange={onOpenChange}
						/>
					))
				}
			/>
		</li>
	);
}
