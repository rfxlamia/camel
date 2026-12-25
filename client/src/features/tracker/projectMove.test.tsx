// #478: what the List row menu and the detail page show while the member is asked
// about a move, and after the answer. Real API client and prompt host.
import {
	act,
	cleanup,
	fireEvent,
	renderHook,
	screen,
	waitFor,
} from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetCardVersions } from "../../shared/cardVersionRegistry";
import { makeWorkItem } from "../../shared/trackerFixtures.test-support";
import { createItemMutationQueue } from "../../shared/trackerItemMutationQueue";
import {
	moveAnswer,
	renderPromptHost,
	serveWorkItems,
	statusOf,
	stopServingWorkItems,
} from "../../shared/workItemServer.test-support";
import { createTrackerItemChanges } from "./trackerItemChanges";
import type { TrackerProject, WorkItem } from "./trackerTypes";
import { UnifiedListMetadata } from "./UnifiedListMetadata";
import type { TrackerDetailData } from "./useTrackerDetailData";
import { useTrackerDetailEditing } from "./useTrackerDetailEditing";

afterEach(() => {
	cleanup();
	resetCardVersions();
	stopServingWorkItems();
});

const item = (over: Partial<WorkItem> = {}) =>
	makeWorkItem({
		id: 8,
		key: "CA-8",
		title: "Dark mode",
		version: 6,
		projectId: 1,
		phaseId: 4,
		status: statusOf("started"),
		...over,
	});
const moved = item({ projectId: 2, phaseId: null, version: 7 });
const project = (id: number, name: string) =>
	({ id, name, position: id, phases: [] }) as unknown as TrackerProject;

const answer = async (name: string) =>
	act(async () => fireEvent.click(await screen.findByRole("button", { name })));
const question = () =>
	screen.findByRole("dialog", { name: "Move CA-8 to Release?" });
/** `now` is what a read of the Task answers; without it the read fails. */
const serve = (now?: WorkItem) =>
	serveWorkItems(({ method, body }) =>
		method === "GET"
			? now
				? { body: now }
				: { status: 500, body: {} }
			: body.confirmMove
				? { body: moved }
				: moveAnswer(),
	);
const patches = (calls: ReturnType<typeof serve>) =>
	calls.filter(({ method }) => method === "PATCH");

/** The row menu over the changes that both Lists use. */
function listRow(start: WorkItem) {
	const showToast = vi.fn();
	const itemsRef = { current: [start] };
	let rerender = () => {};
	const updateItems = (update: (prev: WorkItem[]) => WorkItem[]) => {
		itemsRef.current = update(itemsRef.current);
		rerender();
	};
	const none = { current: [] };
	const changes = createTrackerItemChanges({
		workspaceId: 7,
		itemsRef,
		recoveryBlockedItemKeysRef: { current: new Set() },
		updateItems,
		showToast,
		loadData: vi.fn(),
		queue: createItemMutationQueue(),
		statusesRef: none,
		prioritiesRef: none,
		labelsRef: none,
		membersRef: none,
	});
	function Row() {
		const [, setCount] = useState(0);
		rerender = () => setCount((count) => count + 1);
		return (
			<UnifiedListMetadata
				item={itemsRef.current[0]}
				catalogs={{
					projects: [project(1, "Launch"), project(2, "Release")],
					priorities: [],
				}}
				changes={changes}
				statuses={[]}
			/>
		);
	}
	renderPromptHost(<Row />);
	const pickRelease = async () => {
		fireEvent.click(screen.getByRole("button", { name: /^More properties/ }));
		fireEvent.click(screen.getByRole("button", { name: /^Project:/ }));
		await act(async () => {
			fireEvent.click(screen.getByRole("option", { name: /^Release/ }));
		});
	};
	return { itemsRef, pickRelease, showToast, updateItems };
}
const menu = () => screen.queryByRole("dialog", { name: /^More properties/ });

describe("the project in the List row menu", () => {
	it("stays as stored while the member is asked and after a no", async () => {
		const start = item();
		const calls = serve();
		const row = listRow(start);
		await row.pickRelease();
		await question();
		expect(row.itemsRef.current).toEqual([start]);
		await answer("Cancel");
		expect(row.itemsRef.current).toEqual([start]);
		expect(row.showToast).toHaveBeenCalledWith("Nothing was changed.", "error");
		expect(patches(calls)).toHaveLength(1);
		expect(row.showToast).toHaveBeenCalledOnce();
		expect(menu()).toBeNull();
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "More properties for CA-8" }),
		);
	});

	it.each([
		["a no", "Cancel", moveAnswer()],
		[
			"a yes that is refused",
			"Move task",
			{ status: 409, body: { error: "Try again.", code: "tasks_busy" } },
		],
	])("shows what the server has after %s, at the same version too", async (_name, button, refusal) => {
		// A new Subtask and an ended sprint do not raise the Task's version, and
		// a list load that brings them meanwhile leaves a pending row alone.
		const now = item({
			subtasks: { done: 0, total: 1, canceled: 0 },
			sprintId: null,
		});
		serveWorkItems(({ method, body }) =>
			method === "GET"
				? { body: now }
				: body.confirmMove
					? refusal
					: moveAnswer(),
		);
		const row = listRow(item({ sprintId: 5 }));
		await row.pickRelease();
		await question();
		await answer(button);
		await waitFor(() => expect(row.itemsRef.current).toEqual([now]));
	});

	it("keeps a newer row that arrives while the member is asked", async () => {
		serve(item());
		const row = listRow(item());
		await row.pickRelease();
		await question();
		const newer = item({ projectId: 9, phaseId: null, version: 8 });
		act(() => row.updateItems(() => [newer]));
		await answer("Cancel");
		expect(row.itemsRef.current).toEqual([newer]);
	});

	it("changes after a yes", async () => {
		const calls = serve();
		const row = listRow(item());
		await row.pickRelease();
		await question();
		await answer("Move task");
		await waitFor(() =>
			expect(row.itemsRef.current[0]).toMatchObject({
				projectId: 2,
				phaseId: null,
				version: 7,
			}),
		);
		expect(calls[1].body).toEqual({
			projectId: 2,
			phaseId: null,
			version: 6,
			confirmMove: "t1",
		});
		expect(row.showToast).not.toHaveBeenCalled();
	});

	it("shows a first project at once and keeps the menu open for the phase", async () => {
		const start = item({ projectId: null, phaseId: null });
		let shown: number | null | undefined;
		serveWorkItems(() => {
			shown = row.itemsRef.current[0].projectId;
			return { body: moved };
		});
		const row = listRow(start);
		await row.pickRelease();
		expect(shown).toBe(2);
		expect(menu()).not.toBeNull();
	});
});

describe("the project on the detail page", () => {
	function detailPage(start: WorkItem) {
		const showToast = vi.fn();
		const applyItem = vi.fn();
		const { result } = renderHook(() =>
			useTrackerDetailEditing({
				workspaceId: 7,
				showToast,
				refreshTrackerList: vi.fn(),
				data: {
					item: start,
					itemRef: useRef(start),
					draft: { title: "", description: "", startDate: "", endDate: "" },
					writeStart: () => 0,
					applyItem,
					supersedeLoadsSince: vi.fn(),
					refreshChangelog: vi.fn(),
				} as unknown as TrackerDetailData,
			}),
		);
		return { change: result.current.changeProperty, showToast, applyItem };
	}

	it.each([
		["Cancel", 0],
		["Move task", 1],
	])("asks first, and after %s applies %i change(s)", async (button, applied) => {
		serve();
		renderPromptHost();
		const page = detailPage(item());
		act(() => page.change({ projectId: 2, phaseId: null }));
		await question();
		expect(page.applyItem).not.toHaveBeenCalled();
		await answer(button);
		await waitFor(() => expect(page.applyItem).toHaveBeenCalledTimes(applied));
		expect(page.showToast.mock.calls).toEqual(
			applied ? [] : [["Nothing was changed.", "error"]],
		);
	});
});
