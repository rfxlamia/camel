import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { assigneeIdsEqual } from "./contextPanelPrimitives";
import { useQueuedSave } from "./useQueuedSave";

type Result = "saved" | "conflict" | "error";

/** A save whose results the test resolves one call at a time. */
function deferredSave() {
	const resolvers: Array<(result: Result) => void> = [];
	const save = vi.fn(
		(_ids: number[]) =>
			new Promise<Result>((resolve) => {
				resolvers.push(resolve);
			}),
	);
	const settle = async (result: Result = "saved", alongside?: () => void) => {
		await act(async () => {
			resolvers.shift()?.(result);
			await Promise.resolve();
			alongside?.();
		});
	};
	return { save, settle };
}

const keyOf = (ids: number[]) => [...ids].sort((a, b) => a - b).join(",");

function setup(initial: number[], save: (ids: number[]) => Promise<Result>) {
	const view = renderHook(
		({ current }: { current: number[] }) =>
			useQueuedSave({
				current,
				currentKey: keyOf(current),
				equals: assigneeIdsEqual,
				save,
			}),
		{ initialProps: { current: initial } },
	);
	const add = (id: number) =>
		act(() => {
			view.result.current.update((ids) => [...ids, id]);
		});
	const remove = (id: number) =>
		act(() => {
			view.result.current.update((ids) => ids.filter((x) => x !== id));
		});
	const props = (current: number[]) => view.rerender({ current });
	return { view, add, remove, props };
}

describe("useQueuedSave", () => {
	it("saves a change at once and shows it as selected", () => {
		const { save } = deferredSave();
		const { view, add } = setup([1], save);
		add(2);
		expect(save).toHaveBeenCalledTimes(1);
		expect(save).toHaveBeenCalledWith([1, 2]);
		expect(view.result.current.selected).toEqual([1, 2]);
		expect(view.result.current.busy).toBe(true);
	});

	it("holds a second change until the first save settles", async () => {
		const { save, settle } = deferredSave();
		const { view, add, props } = setup([1], save);
		add(2);
		add(3);
		expect(save).toHaveBeenCalledTimes(1);
		await settle();
		props([1, 2]);
		expect(save).toHaveBeenCalledTimes(2);
		expect(save).toHaveBeenLastCalledWith([1, 2, 3]);
		await settle();
		props([1, 2, 3]);
		expect(save).toHaveBeenCalledTimes(2);
		expect(view.result.current.busy).toBe(false);
	});

	it("composes two changes made in one tick", () => {
		const { save } = deferredSave();
		const { view } = setup([], save);
		act(() => {
			view.result.current.update((ids) => [...ids, 2]);
			view.result.current.update((ids) => [...ids, 3]);
		});
		expect(save).toHaveBeenCalledTimes(1);
		expect(save).toHaveBeenCalledWith([2, 3]);
	});

	it("does not resend when the refresh normalises the saved set", async () => {
		const { save, settle } = deferredSave();
		const { view, add, props } = setup([1], save);
		add(2);
		await settle();
		props([1]);
		expect(save).toHaveBeenCalledTimes(1);
		expect(view.result.current.selected).toEqual([1]);
		expect(view.result.current.busy).toBe(false);
	});

	it("does not resend when props have not refreshed yet", async () => {
		const { save, settle } = deferredSave();
		const { view, add } = setup([1], save);
		add(2);
		await settle();
		expect(save).toHaveBeenCalledTimes(1);
		expect(view.result.current.busy).toBe(false);
	});

	it("sends a revert made during the flight once props catch up", async () => {
		const { save, settle } = deferredSave();
		const { add, remove, props } = setup([1], save);
		add(2);
		remove(2);
		expect(save).toHaveBeenCalledTimes(1);
		// saveCard awaits its refresh, so the result and the new props commit
		// in one batch.
		await settle("saved", () => props([1, 2]));
		expect(save).toHaveBeenCalledTimes(2);
		expect(save).toHaveBeenLastCalledWith([1]);
	});

	it("treats an add-and-remove during the flight as no change", async () => {
		const { save, settle } = deferredSave();
		const { add, remove } = setup([1], save);
		add(2);
		add(3);
		remove(3);
		await settle();
		expect(save).toHaveBeenCalledTimes(1);
	});

	it("drops the queue on a conflict or error, then saves new changes", async () => {
		for (const result of ["conflict", "error"] as const) {
			const { save, settle } = deferredSave();
			const { view, add } = setup([1], save);
			add(2);
			add(3);
			await settle(result);
			expect(save).toHaveBeenCalledTimes(1);
			expect(view.result.current.selected).toEqual([1]);
			expect(view.result.current.busy).toBe(false);
			add(4);
			expect(save).toHaveBeenCalledTimes(2);
			expect(save).toHaveBeenLastCalledWith([1, 4]);
			view.unmount();
		}
	});

	it("recovers from a save that throws", async () => {
		const save = vi.fn().mockRejectedValueOnce(new Error("offline"));
		save.mockResolvedValue("saved");
		const { view, add } = setup([1], save);
		await act(async () => {
			view.result.current.update((ids) => [...ids, 2]);
		});
		expect(view.result.current.busy).toBe(false);
		add(3);
		expect(save).toHaveBeenCalledTimes(2);
	});

	it("does nothing after unmount", async () => {
		const { save, settle } = deferredSave();
		const { view, add } = setup([1], save);
		add(2);
		add(3);
		view.unmount();
		await settle();
		expect(save).toHaveBeenCalledTimes(1);
	});

	it("settles under StrictMode", async () => {
		const { save, settle } = deferredSave();
		const view = renderHook(
			({ current }: { current: number[] }) =>
				useQueuedSave({
					current,
					currentKey: keyOf(current),
					equals: assigneeIdsEqual,
					save,
				}),
			{ initialProps: { current: [1] }, wrapper: StrictMode },
		);
		act(() => {
			view.result.current.update((ids) => [...ids, 2]);
		});
		expect(save).toHaveBeenCalledTimes(1);
		await settle();
		view.rerender({ current: [1, 2] });
		expect(view.result.current.busy).toBe(false);
		expect(save).toHaveBeenCalledTimes(1);
	});
});
