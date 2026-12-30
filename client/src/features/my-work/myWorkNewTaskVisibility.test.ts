// @vitest-environment node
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
	columnId: 1,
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
	it("matches Active-scope search fuzzily over key, title and description", () => {
		const task = created({ key: "B-12", description: "OAuth redirect loop" });
		expect(isCreatedTaskHiddenByView(view({ q: "B-12" }), task)).toBe(false);
		expect(isCreatedTaskHiddenByView(view({ q: "redirect" }), task)).toBe(
			false,
		);
		expect(isCreatedTaskHiddenByView(view({ q: "Fix logn" }), task)).toBe(
			false,
		);
		expect(isCreatedTaskHiddenByView(view({ q: "zzzz" }), task)).toBe(true);
	});
	it("matches All-scope search as a substring over key, title and description", () => {
		const task = created({ key: "B-12", description: "OAuth redirect loop" });
		const all = (q: string) => view({ scope: "all", q });
		expect(isCreatedTaskHiddenByView(all("b-12"), task)).toBe(false);
		expect(isCreatedTaskHiddenByView(all("REDIRECT"), task)).toBe(false);
		expect(isCreatedTaskHiddenByView(all("Fix logn"), task)).toBe(true);
	});
	it("matches an All-scope digit prefix without help from the title", () => {
		const task = created({
			key: "T2-1",
			title: "Rename the board",
			description: "No digits in this copy",
		});
		expect(
			isCreatedTaskHiddenByView(view({ scope: "all", q: "t2-1" }), task),
		).toBe(false);
	});
	it("mirrors the server key predicate in All scope", () => {
		const task = created({ key: "B-12" });
		const all = (q: string) => view({ scope: "all", q });
		expect(isCreatedTaskHiddenByView(all("B-1"), task)).toBe(true);
		expect(isCreatedTaskHiddenByView(all("C-12"), task)).toBe(true);
		expect(isCreatedTaskHiddenByView(all("1"), task)).toBe(false);
		expect(isCreatedTaskHiddenByView(all("ticket 12"), task)).toBe(false);
		expect(isCreatedTaskHiddenByView(all("3"), task)).toBe(true);
	});
	it("hides done-column items in active scope only", () => {
		const done = created({ inDoneColumn: true });
		expect(isCreatedTaskHiddenByView(view({ scope: "active" }), done)).toBe(
			true,
		);
		expect(isCreatedTaskHiddenByView(view({ scope: "all" }), done)).toBe(false);
	});
});
