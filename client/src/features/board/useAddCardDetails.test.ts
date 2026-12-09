// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CREATE_CHECKLIST_MAX_ITEMS } from "./addCardDetailLimits";
import { useAddCardDetails } from "./useAddCardDetails";

describe("useAddCardDetails checklist", () => {
	it("trims, skips blanks, caps, removes and resets", () => {
		const { result } = renderHook(() => useAddCardDetails());
		act(() => {
			result.current.addChecklistItem("  A ");
			result.current.addChecklistItem("  ");
			result.current.addChecklistItem("B");
		});
		expect(result.current.details.checklist).toEqual(["A", "B"]);

		act(() => result.current.removeChecklistItem(0));
		expect(result.current.details.checklist).toEqual(["B"]);

		act(() => {
			for (let i = 0; i < CREATE_CHECKLIST_MAX_ITEMS + 5; i++) {
				result.current.addChecklistItem(`Item ${i}`);
			}
		});
		expect(result.current.details.checklist).toHaveLength(
			CREATE_CHECKLIST_MAX_ITEMS,
		);

		act(() => result.current.setChecklistDraft("Pending"));
		expect(result.current.details.checklist).toHaveLength(
			CREATE_CHECKLIST_MAX_ITEMS,
		);

		act(() => result.current.resetDetails());
		expect(result.current.details).toEqual({ description: "", checklist: [] });
		expect(result.current.checklistDraft).toBe("");
	});
});
