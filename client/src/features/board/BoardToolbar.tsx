import { useMemo } from "react";
import { wipStatus } from "../../shared/formatting";
import type { Column } from "../../types";
import type { BoardViewMode } from "./boardViewPrefs";
import ViewSwitcher from "./ViewSwitcher";

function StatChip({
	dot,
	value,
	label,
}: {
	dot: string;
	value: number | string;
	label: string;
}) {
	return (
		<span className="inline-flex items-center gap-2 rounded-md border border-neutral-200 bg-white px-3 py-1.5 shadow-sm">
			<span className={`size-2 rounded-full ${dot}`} aria-hidden />
			<span className="flex flex-col leading-tight">
				<span className="text-base font-bold tabular-nums text-ink">
					{value}
				</span>
				<span className="text-sm text-neutral-600">{label}</span>
			</span>
		</span>
	);
}

export function BoardHeaderStats({ columns }: { columns: Column[] | null }) {
	const s = useMemo(() => {
		let total = 0;
		let active = 0;
		let done = 0;
		for (const col of columns ?? []) {
			total += col.cards.length;
			for (const c of col.cards) {
				if (c.doneAt) done++;
				else if (c.startedAt) active++;
			}
		}
		return { total, active, done };
	}, [columns]);

	if (!columns?.length) return null;
	return (
		<div
			role="group"
			aria-label="Board statistics"
			className="order-last flex w-full min-w-0 flex-wrap items-center gap-2 md:order-none md:w-auto"
		>
			<StatChip dot="bg-neutral-500" value={s.total} label="cards" />
			<StatChip dot="bg-primary-500" value={s.active} label="in progress" />
			<StatChip dot="bg-success-500" value={s.done} label="done" />
		</div>
	);
}

export function BoardToolbar({
	columns,
	boardViewMode,
	setBoardViewMode,
}: {
	columns: Column[];
	boardViewMode: BoardViewMode;
	setBoardViewMode: (mode: BoardViewMode) => void;
}) {
	const hasColumns = columns.length > 0;
	const over = columns.filter(
		(column) => wipStatus(column.cards.length, column.wipLimit) === "over",
	).length;

	return (
		<div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-neutral-200 bg-white px-4 py-2.5 md:px-6">
			<ViewSwitcher value={boardViewMode} onChange={setBoardViewMode} />
			<div className="ml-auto flex flex-wrap items-center gap-2">
				{hasColumns &&
					(over > 0 ? (
						<span className="inline-flex items-center gap-1.5 rounded-md bg-error-100 px-2.5 py-1 text-xs font-medium text-error-900">
							<span
								className="h-1.5 w-1.5 rounded-full bg-error-500"
								aria-hidden
							/>
							WIP over in {over} column{over === 1 ? "" : "s"}
						</span>
					) : (
						<span className="inline-flex items-center gap-1.5 rounded-md bg-success-100 px-2.5 py-1 text-xs font-medium text-success-900">
							<span
								className="h-1.5 w-1.5 rounded-full bg-success-500"
								aria-hidden
							/>
							Flow healthy
						</span>
					))}
			</div>
		</div>
	);
}
