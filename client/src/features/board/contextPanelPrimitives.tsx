import type { ReactNode } from "react";
import { inputBaseClass, inputOkClass } from "../../shared/atomClasses";
import type { Card } from "../../types";
import { formatRelativeTime } from "../../types";

export type FocusEntryButtonRenderer = (props: {
	source: "board";
	taskId: number;
	taskKey: string | null;
}) => ReactNode;

export const inputClass = `mt-1 w-full px-3 py-2 text-base ${inputBaseClass} ${inputOkClass}`;

export function issueIdentifierFromUrl(issueUrl: string): string {
	const segment = issueUrl.split("/").pop();
	return segment ?? issueUrl;
}

export function assigneeIdsEqual(a: number[], b: number[]): boolean {
	if (a.length !== b.length) return false;
	const sortedA = [...a].sort((x, y) => x - y);
	const sortedB = [...b].sort((x, y) => x - y);
	return sortedA.every((id, i) => id === sortedB[i]);
}

export function labelIdsEqual(a: number[], b: number[]): boolean {
	return assigneeIdsEqual(a, b);
}

export interface TaxonomyBaseline {
	priorityId: number | null;
	labelIds: number[];
	projectId: number | null;
	phaseId: number | null;
}

export function taxonomyFromCard(card: Card): TaxonomyBaseline {
	return {
		priorityId: card.priority?.id ?? null,
		labelIds: (card.labels ?? []).map((l) => l.id),
		projectId: card.projectId ?? null,
		phaseId: card.phaseId ?? null,
	};
}

export function MetaRow({
	label,
	value,
	display,
}: {
	label: string;
	value: string | null;
	/** When passed, shown as-is. Null becomes an em dash and skips relative time. */
	display?: string | null;
}) {
	const text =
		display !== undefined
			? (display ?? "—")
			: value
				? formatRelativeTime(value)
				: "—";
	return (
		<div className="flex items-baseline justify-between gap-3">
			<dt className="text-sm text-neutral-600">{label}</dt>
			<dd className="text-sm text-neutral-800">{text}</dd>
		</div>
	);
}
