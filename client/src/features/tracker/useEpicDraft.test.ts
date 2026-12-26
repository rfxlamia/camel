import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

import { ApiError } from "../../api";
import { makeEpic } from "../../shared/trackerFixtures.test-support";
import type { TrackerEpic } from "./trackerTypes";
import { type EpicChanges, useEpicDraft } from "./useEpicDraft";

const first = makeEpic({ id: 40, title: "Checkout", description: "Old" });
const save =
	vi.fn<(changes: EpicChanges, version: number) => Promise<TrackerEpic>>();
/** The server: trims text and refuses an old version. */
let stored: TrackerEpic;

const conflict = () => new ApiError("stale", 409, "version_conflict");
const refusal = () => new ApiError("Finish 2 tasks first.", 409, "open_tasks");

beforeEach(() => {
	stored = first;
	save.mockReset();
	save.mockImplementation(async (changes, version) => {
		if (version !== stored.version) throw conflict();
		stored = { ...stored, ...changes, version: version + 1 };
		stored.title = stored.title.trim();
		stored.description = stored.description.trim();
		return stored;
	});
});

const start = () =>
	renderHook(({ epic }) => useEpicDraft(epic, save), {
		initialProps: { epic: first },
	});

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((yes, no) => {
		resolve = yes;
		reject = no;
	});
	return { promise, resolve, reject };
}

describe("useEpicDraft", () => {
	it("saves the title and then the state, each on the version before it", async () => {
		const { result } = start();
		await act(async () => {
			result.current.edit("title", "Fast checkout");
			void result.current.commit();
			result.current.edit("state", "in_progress");
			await result.current.commit();
		});
		expect(save.mock.calls).toEqual([
			[{ title: "Fast checkout" }, 1],
			[{ state: "in_progress" }, 2],
		]);
		expect(result.current).toMatchObject({ unsaved: false, error: null });
	});

	it("is clean after the server trimmed the text, and sends nothing for spaces", async () => {
		const { result } = start();
		act(() => result.current.edit("title", "Fast "));
		expect(result.current.values.title).toBe("Fast ");
		await act(() => result.current.commit());
		expect(result.current).toMatchObject({
			unsaved: false,
			values: { title: "Fast" },
		});
		act(() => result.current.edit("title", "Fast "));
		await act(() => result.current.commit());
		expect(save).toHaveBeenCalledTimes(1);
	});

	it("keeps what is typed during a save, also when it is the old text", async () => {
		const answer = deferred<TrackerEpic>();
		save.mockReturnValueOnce(answer.promise);
		const { result } = start();
		act(() => {
			result.current.edit("title", "B");
			void result.current.commit();
		});
		await act(async () => {});
		expect(result.current.saving).toBe(true);
		act(() => result.current.edit("title", "Checkout"));
		stored = { ...first, title: "B", version: 2 };
		await act(async () => answer.resolve(stored));
		expect(result.current).toMatchObject({
			unsaved: true,
			values: { title: "Checkout" },
		});
		await act(() => result.current.commit());
		expect(save).toHaveBeenLastCalledWith({ title: "Checkout" }, 2);
	});

	it("keeps the draft after a failure and sends it again", async () => {
		save.mockRejectedValueOnce(new Error("offline"));
		const { result } = start();
		act(() => result.current.edit("description", "New"));
		await act(() => result.current.commit());
		expect(result.current).toMatchObject({
			unsaved: true,
			values: { description: "New" },
			error: "Couldn't save your changes. Check your connection and try again.",
		});
		await act(() => result.current.retry());
		expect(stored.description).toBe("New");
		expect(result.current).toMatchObject({ unsaved: false, error: null });
	});

	it("stays paused after a conflict until told to try again", async () => {
		stored = { ...first, description: "Theirs", version: 2 };
		const { result, rerender } = start();
		act(() => result.current.edit("title", "Mine"));
		await act(() => result.current.commit());
		rerender({ epic: stored });
		expect(result.current.values).toMatchObject({
			title: "Mine",
			description: "Theirs",
		});
		await act(() => result.current.commit());
		expect(save).toHaveBeenCalledTimes(1);
		expect(result.current.error).toMatch(/Someone else changed this epic/);

		// A later change of theirs shows too, and is not overwritten.
		stored = { ...stored, description: "Theirs again", version: 3 };
		rerender({ epic: stored });
		expect(result.current.values.description).toBe("Theirs again");
		await act(() => result.current.retry());
		expect(save).toHaveBeenLastCalledWith({ title: "Mine" }, 3);
		expect(stored.description).toBe("Theirs again");
	});

	it("does not overwrite a change of the same field it has seen arrive", async () => {
		const { result, rerender } = start();
		act(() => result.current.edit("title", "Mine"));
		stored = { ...first, title: "Theirs", version: 2 };
		rerender({ epic: stored });
		expect(await act(() => result.current.flush())).toBe(false);
		expect(save).not.toHaveBeenCalled();
		await act(() => result.current.retry());
		expect(stored.title).toBe("Mine");
	});

	it("is done with a conflict once the draft is taken back", async () => {
		const { result, rerender } = start();
		act(() => result.current.edit("title", "Mine"));
		stored = { ...first, title: "Theirs", version: 2 };
		rerender({ epic: stored });
		await act(() => result.current.commit());
		act(() => result.current.edit("title", "Theirs"));
		expect(await act(() => result.current.flush())).toBe(true);
		expect(result.current.error).toBeNull();
	});

	it("puts a refused state back with the reason, and keeps the title", async () => {
		save.mockImplementationOnce(save.getMockImplementation()!);
		save.mockRejectedValueOnce(refusal());
		const { result } = start();
		act(() => {
			result.current.edit("title", "Fast");
			result.current.edit("state", "done");
		});
		const left = await act(() => result.current.flush());
		// The caller must not close over the reason.
		expect(left).toBe(false);
		expect(stored.title).toBe("Fast");
		expect(result.current).toMatchObject({
			values: { title: "Fast", state: "planned" },
			error: "Finish 2 tasks first.",
			unsaved: false,
		});
		expect(await act(() => result.current.flush())).toBe(true);
	});

	it("never sends an empty title, but saves the rest", async () => {
		const { result } = start();
		act(() => {
			result.current.edit("title", " ");
			result.current.edit("description", "New");
		});
		expect(await act(() => result.current.flush())).toBe(false);
		expect(save.mock.calls).toEqual([[{ description: "New" }, 1]]);
		expect(result.current.titleMissing).toBe(true);
		act(() => result.current.discard());
		expect(result.current).toMatchObject({
			unsaved: false,
			titleMissing: false,
			values: { title: "Checkout" },
		});
	});
});
