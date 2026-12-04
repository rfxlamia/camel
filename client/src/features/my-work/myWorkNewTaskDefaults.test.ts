import { describe, expect, it } from "vitest";
import type { Workspace } from "../workspaces";
import { resolveNewTaskDefaults } from "./myWorkNewTaskDefaults";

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
