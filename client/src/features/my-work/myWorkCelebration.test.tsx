// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
	beginMyWorkMutation,
	myWorkMutationIdentity,
	resetMyWorkMutationsForTests,
	settleMyWorkMutation,
} from "../../shared/workItemMutations";
import {
	resetMyWorkCelebrationsForTests,
	useCelebrateOnce,
} from "./myWorkCelebration";
import { item } from "./myWorkTestSupport";

afterEach(() => {
	cleanup();
	resetMyWorkMutationsForTests();
	resetMyWorkCelebrationsForTests();
});

const task = item(1, "started");
const identity = myWorkMutationIdentity(task);

describe("useCelebrateOnce", () => {
	it("celebrates when a mounted row saw the mutation pending, then success", () => {
		const { result } = renderHook(() => useCelebrateOnce(identity));
		let sequence = 0;
		act(() => {
			sequence = beginMyWorkMutation(task);
		});
		expect(result.current).toBe(false);
		act(() => {
			settleMyWorkMutation(task, sequence, "success");
		});
		expect(result.current).toBe(true);
	});

	it("celebrates in a row that mounts after the regroup, only once", () => {
		const first = renderHook(() => useCelebrateOnce(identity));
		let sequence = 0;
		act(() => {
			sequence = beginMyWorkMutation(task);
		});
		first.unmount();
		act(() => {
			settleMyWorkMutation(task, sequence, "success");
		});
		const regrouped = renderHook(() => useCelebrateOnce(identity));
		expect(regrouped.result.current).toBe(true);
		regrouped.unmount();
		const later = renderHook(() => useCelebrateOnce(identity));
		expect(later.result.current).toBe(false);
	});

	it("does not celebrate a success no mounted row saw pending", () => {
		const sequence = beginMyWorkMutation(task);
		settleMyWorkMutation(task, sequence, "success");
		const { result } = renderHook(() => useCelebrateOnce(identity));
		expect(result.current).toBe(false);
	});
});
