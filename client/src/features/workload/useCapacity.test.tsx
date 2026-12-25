import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getCapacity: vi.fn() }));
vi.mock("./workloadApi", () => ({ workloadApi: mocks }));

import { useCapacity } from "./useCapacity";

const report = (from: string) => ({ week: { from, to: from }, members: [] });

const hook = () =>
	renderHook(({ week }) => useCapacity(7, week), {
		initialProps: { week: "this" as "this" | "next" },
	});

describe("useCapacity", () => {
	beforeEach(() => {
		mocks.getCapacity.mockReset();
		mocks.getCapacity.mockImplementation(async (_id, week) => report(week));
	});

	it("keeps the shown week until the chosen one arrives or fails", async () => {
		const { result, rerender } = hook();
		await waitFor(() => expect(result.current.report).toEqual(report("this")));
		mocks.getCapacity.mockRejectedValue(new Error("down"));
		rerender({ week: "next" });
		await waitFor(() => expect(result.current.error).toBe(true));
		expect(result.current.report).toEqual(report("this"));
		expect(result.current.reportWeek).toBe("this");
	});

	it("ignores an older answer that arrives late", async () => {
		let resolveOld: (value: unknown) => void = () => {};
		mocks.getCapacity.mockImplementationOnce(
			() => new Promise((resolve) => (resolveOld = resolve)),
		);
		const { result, rerender } = hook();
		rerender({ week: "next" });
		await waitFor(() => expect(result.current.reportWeek).toBe("next"));
		await act(async () => resolveOld(report("this")));
		expect(result.current.report).toEqual(report("next"));
	});

	it("reloads the chosen week through a reload captured before", async () => {
		const { result, rerender } = hook();
		const captured = result.current.reload;
		rerender({ week: "next" });
		await waitFor(() => expect(result.current.reportWeek).toBe("next"));
		await act(() => captured());
		expect(mocks.getCapacity).toHaveBeenLastCalledWith(7, "next");
		expect(result.current.reportWeek).toBe("next");
	});
});
