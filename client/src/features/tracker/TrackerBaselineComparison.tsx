import { useId } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { formatDueDate } from "../../shared/boardViewUtils";
import { type BaselineRow, compareBaseline } from "./trackerBaselineDiff";
import type { TrackerPhase, WorkItem } from "./trackerTypes";
import { useBaselineSnapshot } from "./useBaselineSnapshot";

/** With the year, since a baseline can be a year old; read from the string. */
const dateText = (date: string | null | undefined) =>
	date ? `${formatDueDate(date)}, ${date.slice(0, 4)}` : "—";

function differenceText(days: number | null) {
	if (days === null) return "—";
	if (days === 0) return "No change";
	const count = Math.abs(days);
	return `${count} ${count === 1 ? "day" : "days"} ${days > 0 ? "later" : "earlier"}`;
}

const COLUMNS = [
	"Planned start",
	"Current start",
	"Start difference",
	"Planned end",
	"Current end",
	"End difference",
];

function RowTable({ title, rows }: { title: string; rows: BaselineRow[] }) {
	if (rows.length === 0) return null;
	return (
		<table className="w-full min-w-[56rem] table-fixed border-collapse text-left text-sm">
			<caption className="pt-3 pb-1 text-left font-semibold text-content">
				{title}
			</caption>
			<thead>
				<tr className="text-muted">
					<th scope="col" className="w-1/4 py-1 pr-4 font-medium">
						Work
					</th>
					{COLUMNS.map((column) => (
						<th key={column} scope="col" className="py-1 pr-4 font-medium">
							{column}
						</th>
					))}
				</tr>
			</thead>
			<tbody>
				{rows.map((row) => (
					<tr
						key={`${row.kind}-${row.id}`}
						className="border-line border-t align-top"
					>
						<th scope="row" className="break-words py-1.5 pr-4 font-medium">
							<span className="block text-content">
								{row.kind === "phase" ? `Phase · ${row.label}` : row.label}
							</span>
							{row.notes.map((note) => (
								<span key={note} className="block text-muted">
									{note}
								</span>
							))}
						</th>
						{[
							dateText(row.planned?.start),
							dateText(row.current?.start),
							differenceText(row.startDays),
							dateText(row.planned?.end),
							dateText(row.current?.end),
							differenceText(row.endDays),
						].map((text, index) => (
							<td key={COLUMNS[index]} className="py-1.5 pr-4 tabular-nums">
								{text}
							</td>
						))}
					</tr>
				))}
			</tbody>
		</table>
	);
}

/**
 * The project now against one baseline: what changed, was added and was
 * removed (#412). It covers the whole project, whatever filter is on.
 */
export function TrackerBaselineComparison({
	workspaceId,
	projectId,
	baselineId,
	name,
	phases,
	items,
}: {
	workspaceId: number;
	projectId: number;
	baselineId: number;
	name: string;
	phases: TrackerPhase[];
	/** Every Task of the project. */
	items: WorkItem[];
}) {
	const headingId = useId();
	const { snapshot, failed, retry } = useBaselineSnapshot(
		workspaceId,
		projectId,
		baselineId,
	);

	if (failed) {
		return (
			<div
				role="alert"
				className="flex flex-wrap items-center gap-3 pb-3 text-error-700 text-sm"
			>
				Couldn't load this baseline.
				<button type="button" className={buttonSecondaryClass} onClick={retry}>
					Try again
				</button>
			</div>
		);
	}
	if (!snapshot) {
		return (
			<p role="status" className="pb-3 text-muted text-sm">
				Loading baseline…
			</p>
		);
	}

	const { changed, added, removed } = compareBaseline(snapshot, phases, items);
	const same = changed.length + added.length + removed.length === 0;

	return (
		<section
			aria-labelledby={headingId}
			className="mb-4 rounded-xl border border-line bg-elevated p-4"
		>
			<h2 id={headingId} className="font-semibold text-base text-content">
				Changes since {name}
			</h2>
			{same ? (
				<p className="pt-2 text-muted text-sm">
					Nothing has changed since this baseline.
				</p>
			) : (
				<section
					aria-label="Baseline comparison tables"
					tabIndex={0}
					className="max-h-96 overflow-auto rounded-md focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
				>
					<RowTable title="Changed" rows={changed} />
					<RowTable title="Added" rows={added} />
					<RowTable title="Removed" rows={removed} />
				</section>
			)}
		</section>
	);
}
