// Shared My Work fixtures and setup for MyWorkPage and MyWorkDetailSheet tests.
import { useLocation } from "react-router";
import type { MyWorkItem, MyWorkListResponse } from "./myWorkTypes";

export function makeMyWorkItem(
	overrides: Partial<MyWorkItem> & { id: number; key: string },
): MyWorkItem {
	const { id, key, ...rest } = overrides;
	const workspaceId = overrides.workspaceId ?? 7;
	const workspaceName = overrides.workspaceName ?? "Atlas";
	const source = overrides.source ?? "tracker";
	const statusCategory = overrides.statusCategory ?? "started";
	return {
		id,
		key,
		title: overrides.title ?? key,
		description: overrides.description ?? "",
		source,
		status: {
			id: overrides.id,
			kind: "status",
			name: statusCategory === "started" ? "In progress" : statusCategory,
			position: overrides.id,
			colour: "#4e759d",
			category: statusCategory,
			slot: statusCategory === "started" ? "in_progress" : null,
		},
		priority: null,
		labels: [],
		assignees: [],
		version: 1,
		createdAt: "2026-09-11T00:00:00.000Z",
		updatedAt: "2026-09-11T00:00:00.000Z",
		workspace: {
			id: workspaceId,
			name: workspaceName,
			timezone: "Asia/Jakarta",
		},
		workspaceId,
		workspaceName,
		identity: { workspaceId, source, key: overrides.key },
		statusCategory,
		canMarkDone: true,
		markDoneReason: null,
		...rest,
	};
}

export function myWorkResponse(items: MyWorkItem[]): MyWorkListResponse {
	return { items, nextCursor: null };
}

export function LocationProbe() {
	const location = useLocation();
	return (
		<output data-testid="location">
			{location.pathname}
			{location.search}
		</output>
	);
}

export function setDocumentHidden(hidden: boolean): void {
	Object.defineProperty(document, "hidden", {
		configurable: true,
		value: hidden,
	});
}
