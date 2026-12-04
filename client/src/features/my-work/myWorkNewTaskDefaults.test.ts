import { describe, expect, it } from "vitest";
import type { Column } from "../board";
import type { Workspace } from "../workspaces";
import {
	defaultBoardColumnId,
	resolveNewTaskDefaults,
} from "./myWorkNewTaskDefaults";

function ws(id: number, isPersonal = false): Workspace {
	return {
		id,
		name: `W${id}`,
		role: "member",
		isPersonal,
		memberCount: 1,
	};
}

describe("resolveNewTaskDefaults", () => {
	const list = [ws(1, true), ws(2), ws(3)];

	it("falls back to the active workspace with board destination", () => {
		expect(resolveNewTaskDefaults(list, null, 2)).toEqual({
			workspaceId: 2,
			destination: "board",
		});
	});

	it("uses the remembered target when it is still a membership", () => {
		expect(
			resolveNewTaskDefaults(
				list,
				{ workspaceId: 3, destination: "tracker" },
				2,
			),
		).toEqual({ workspaceId: 3, destination: "tracker" });
	});

	it("falls back to the first workspace when remembered is stale and nothing is active", () => {
		expect(
			resolveNewTaskDefaults(
				list,
				{ workspaceId: 9, destination: "tracker" },
				null,
			),
		).toEqual({ workspaceId: 1, destination: "board" });
	});

	it("returns null for an empty list", () => {
		expect(resolveNewTaskDefaults([], null, 2)).toBeNull();
	});

	it("does not mutate the input", () => {
		const copy = [...list];
		resolveNewTaskDefaults(list, null, 2);
		expect(list).toEqual(copy);
	});
});

function col(
	id: number,
	position: number,
	extra: Partial<Column> = {},
): Column {
	return {
		id,
		title: `C${id}`,
		position,
		wipLimit: null,
		policy: "",
		isDone: false,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards: [],
		...extra,
	};
}

describe("defaultBoardColumnId", () => {
	it("picks the lowest-position non-done column from unsorted input", () => {
		const columns = [
			col(30, 3072, { isDone: true }),
			col(20, 2048),
			col(10, 1024),
		];
		expect(defaultBoardColumnId(columns)).toBe(10);
	});

	it("still picks a WIP-full first column", () => {
		const full = col(10, 1024, {
			wipLimit: 1,
			cards: [{ id: 1 } as Column["cards"][number]],
		});
		expect(defaultBoardColumnId([col(20, 2048), full])).toBe(10);
	});

	it("returns null for only done columns or an empty array", () => {
		expect(defaultBoardColumnId([col(1, 1, { isDone: true })])).toBeNull();
		expect(defaultBoardColumnId([])).toBeNull();
	});

	it("breaks position ties by lower id", () => {
		expect(defaultBoardColumnId([col(8, 1024), col(5, 1024)])).toBe(5);
	});

	it("does not mutate the input", () => {
		const columns = [col(2, 2), col(1, 1)];
		defaultBoardColumnId(columns);
		expect(columns.map((c) => c.id)).toEqual([2, 1]);
	});
});
