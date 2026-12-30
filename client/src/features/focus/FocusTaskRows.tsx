import type { KeyboardEvent, ReactNode } from "react";

/** One pickable task, whether it came from my work or from search. */
export type PickerRow = {
	rowKey: string;
	id: number;
	columnId: number | null;
	title: string;
	taskKey: string | null;
};

const rowClass =
	"flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-neutral-200/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-wait disabled:opacity-60 motion-reduce:transition-none";

export function PickerStatus({ children }: { children: ReactNode }) {
	return (
		<p role="status" className="text-center text-sm text-neutral-500">
			{children}
		</p>
	);
}

export function TaskRows({
	rows,
	disabled,
	onPick,
}: {
	rows: PickerRow[];
	disabled: boolean;
	onPick: (row: PickerRow) => void;
}) {
	return (
		<ul className="mt-2 flex flex-col gap-0.5">
			{rows.map((row) => (
				<li key={row.rowKey}>
					<button
						type="button"
						data-picker-row
						disabled={disabled}
						onClick={() => onPick(row)}
						className={rowClass}
					>
						<span className="min-w-0 flex-1 truncate text-sm font-medium text-neutral-900">
							{row.title}
						</span>
						{row.taskKey ? (
							<span className="shrink-0 font-mono text-xs text-neutral-500">
								{row.taskKey}
							</span>
						) : null}
						<span className="shrink-0 rounded-full bg-neutral-200 px-2 py-0.5 text-xs text-neutral-600">
							{row.columnId != null ? "Board" : "Tracker"}
						</span>
					</button>
				</li>
			))}
		</ul>
	);
}

/**
 * Arrow keys walk from the search box into the rows and back. Rows are
 * native buttons, so Enter and Space already pick.
 */
export function moveFocusWithArrows(
	event: KeyboardEvent<HTMLElement>,
	box: HTMLInputElement | null,
	list: HTMLElement | null,
) {
	if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
	const rows = Array.from(
		list?.querySelectorAll<HTMLButtonElement>("[data-picker-row]") ?? [],
	);
	if (rows.length === 0) return;
	const current = rows.indexOf(document.activeElement as HTMLButtonElement);
	const next =
		event.key === "ArrowDown"
			? Math.min(current + 1, rows.length - 1)
			: current - 1;
	event.preventDefault();
	if (next < 0) box?.focus();
	else rows[next].focus();
}
