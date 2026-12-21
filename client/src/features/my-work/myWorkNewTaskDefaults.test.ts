import { beforeEach, describe, expect, it } from "vitest";
import type { Workspace } from "../workspaces";
import {
	forgetRememberedWorkspace,
	readRememberedNewTaskTarget,
	resolveNewTaskDefaults,
	writeRememberedNewTaskTarget,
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

describe("remembered new-task target storage", () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it("round-trips per user", () => {
		writeRememberedNewTaskTarget(7, { workspaceId: 3, destination: "tracker" });
		expect(readRememberedNewTaskTarget(7)).toEqual({
			workspaceId: 3,
			destination: "tracker",
		});
		expect(readRememberedNewTaskTarget(8)).toBeNull();
	});

	it("returns null for corrupt JSON or unknown destination", () => {
		const key = "camel:my-work:new-task-target:7";
		localStorage.setItem(key, "{not json");
		expect(readRememberedNewTaskTarget(7)).toBeNull();
		localStorage.setItem(
			key,
			JSON.stringify({ workspaceId: 3, destination: "x" }),
		);
		expect(readRememberedNewTaskTarget(7)).toBeNull();
		localStorage.setItem(
			key,
			JSON.stringify({ workspaceId: "3", destination: "board" }),
		);
		expect(readRememberedNewTaskTarget(7)).toBeNull();
	});

	it("forgets only when the workspace matches", () => {
		writeRememberedNewTaskTarget(7, { workspaceId: 3, destination: "board" });
		forgetRememberedWorkspace(7, 4);
		expect(readRememberedNewTaskTarget(7)).not.toBeNull();
		forgetRememberedWorkspace(7, 3);
		expect(readRememberedNewTaskTarget(7)).toBeNull();
	});

	it("never throws when storage fails", () => {
		const orig = Storage.prototype.getItem;
		Storage.prototype.getItem = () => {
			throw new Error("denied");
		};
		try {
			expect(readRememberedNewTaskTarget(7)).toBeNull();
		} finally {
			Storage.prototype.getItem = orig;
		}
	});
});
