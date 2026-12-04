import { describe, expect, it } from "vitest";
import {
	type CreatedTaskInfo,
	isCreatedTaskHiddenByView,
} from "./myWorkNewTaskVisibility";
import type { MyWorkViewState } from "./myWorkUtils";

const view = (over: Partial<MyWorkViewState> = {}): MyWorkViewState => ({
	scope: "active",
	workspaceId: "",
	source: "",
	q: "",
	page: 1,
	...over,
});
const created = (over: Partial<CreatedTaskInfo> = {}): CreatedTaskInfo => ({
	workspaceId: 2,
	source: "board",
	title: "Fix login",
	inDoneColumn: false,
	...over,
});

describe("isCreatedTaskHiddenByView", () => {
	it("is not hidden under an unfiltered view", () => {
		expect(isCreatedTaskHiddenByView(view(), created())).toBe(false);
	});
	it("is hidden by a different workspace filter", () => {
		expect(isCreatedTaskHiddenByView(view({ workspaceId: 1 }), created())).toBe(
			true,
		);
	});
	it("is hidden by a mismatched source filter", () => {
		expect(
			isCreatedTaskHiddenByView(view({ source: "tracker" }), created()),
		).toBe(true);
	});
	it("matches q case-insensitively against the title", () => {
		expect(isCreatedTaskHiddenByView(view({ q: "zzz" }), created())).toBe(true);
		expect(isCreatedTaskHiddenByView(view({ q: "LOGIN" }), created())).toBe(
			false,
		);
	});
	it("hides done-column items in active scope only", () => {
		const done = created({ inDoneColumn: true });
		expect(isCreatedTaskHiddenByView(view({ scope: "active" }), done)).toBe(
			true,
		);
		expect(isCreatedTaskHiddenByView(view({ scope: "all" }), done)).toBe(false);
	});
});
