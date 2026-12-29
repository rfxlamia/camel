import type { ReactNode } from "react";

export type Column = {
	key: string;
	value: number;
	/** Under the column: a date, usually. */
	foot: ReactNode;
};

/** Upright columns that fill their card: the value above, a hatched track behind. */
export function ColumnBars({
	columns,
	label,
}: {
	columns: Column[];
	label?: string;
}) {
	const size = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
	const peak = Math.max(1, ...columns.map((column) => size(column.value)));
	return (
		<ol aria-label={label} className="mt-4 flex min-h-48 flex-1 gap-2">
			{columns.map(({ key, value, foot }) => (
				<li
					key={key}
					className="flex min-w-0 flex-1 flex-col items-center gap-1.5 tabular-nums"
				>
					<span className="font-semibold">{value}</span>
					<div className="relative min-h-32 w-full flex-1 rounded-md bg-[repeating-linear-gradient(135deg,var(--chart-grid)_0_1px,transparent_1px_7px)]">
						<div
							aria-hidden
							className="absolute inset-x-0 bottom-0 rounded-md bg-[var(--chart-throughput)]"
							style={{
								height: size(value)
									? `${Math.max(3, (size(value) / peak) * 100)}%`
									: 0,
							}}
						/>
					</div>
					<span className="max-w-full truncate text-sm text-label">{foot}</span>
				</li>
			))}
		</ol>
	);
}
