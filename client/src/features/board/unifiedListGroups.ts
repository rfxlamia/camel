import type { TrackerGroupBy } from "../../shared/trackerUtils";
import type { Column } from "../../types";
import type { TrackerProject, WorkItem } from "../tracker";

export type UnifiedListGroupBy = TrackerGroupBy | "column";

type Group = {
	id: number | null;
	name: string;
	order: number;
	items: WorkItem[];
};

export function groupUnifiedList(
	items: WorkItem[],
	groupBy: UnifiedListGroupBy,
	columns: readonly Column[],
	projects: readonly TrackerProject[],
) {
	const columnById = new Map(
		columns.map((column, order) => [column.id, { column, order }]),
	);
	const projectById = new Map(projects.map((project) => [project.id, project]));
	const groups = new Map<number | null, Group>();
	const fallbackOrder = Number.POSITIVE_INFINITY;
	for (const item of items) {
		let id: number | null;
		let name: string;
		let order = fallbackOrder;
		switch (groupBy) {
			case "column": {
				id = item.columnId ?? null;
				const known = id === null ? undefined : columnById.get(id);
				name =
					id === null
						? "Tanpa kolom"
						: (known?.column.title ?? item.columnName ?? "Unnamed column");
				order = known?.order ?? fallbackOrder;
				break;
			}
			case "project": {
				id = item.projectId ?? null;
				const project = id === null ? undefined : projectById.get(id);
				name = id === null ? "No project" : (project?.name ?? `Project #${id}`);
				order = project?.position ?? fallbackOrder;
				break;
			}
			default: {
				const value = item[groupBy];
				id = value?.id ?? null;
				name =
					value?.name ?? (groupBy === "status" ? "No status" : "No priority");
				order = value?.position ?? fallbackOrder;
			}
		}
		const existing = groups.get(id);
		if (existing) existing.items.push(item);
		else groups.set(id, { id, name, order, items: [item] });
	}

	return [...groups.values()]
		.sort(
			(a, b) =>
				Number(a.id === null) - Number(b.id === null) ||
				a.order - b.order ||
				a.name.localeCompare(b.name) ||
				(a.id ?? 0) - (b.id ?? 0),
		)
		.map((group) => ({
			...group,
			items: group.items.sort(
				(a, b) => (a.position ?? 0) - (b.position ?? 0) || a.id - b.id,
			),
		}));
}
