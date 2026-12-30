import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MyWorkDoneToggle, TOGGLE_SLOT } from "./MyWorkDoneToggle";
import type { MyWorkDoneActionController } from "./useMyWorkDoneAction";
import type { MyWorkInProgressController } from "./useMyWorkInProgress";

const inProgress: MyWorkInProgressController = {
	load: () => {},
	statuses: null,
	statusId: null,
	inFlight: false,
	message: null,
	clearMessage: () => {},
	choose: async () => {},
};

afterEach(() => cleanup());

function controller(
	overrides: Partial<MyWorkDoneActionController> = {},
): MyWorkDoneActionController {
	return {
		identity: "7:AT-17",
		reasonId: "reason-7",
		handleClick: () => {},
		inFlight: false,
		completed: false,
		hideButton: false,
		disabledReason: null,
		message: null,
		...overrides,
	};
}

describe("MyWorkDoneToggle", () => {
	it("is a round status button in the group tone", () => {
		render(
			<MyWorkDoneToggle
				inProgress={inProgress}
				controller={controller()}
				group="backlog"
			/>,
		);
		const button = screen.getByRole("button", { name: "Change status" });
		expect(button.getAttribute("data-testid")).toBe(
			"my-work-done-action-7-AT-17",
		);
		expect(button.getAttribute("aria-describedby")).toBe("reason-7");
		expect(button.className).toContain("rounded-full");
		expect(button.className).toContain("motion-safe:active:scale-[0.97]");
		expect(button.className).toContain("any-pointer-coarse:h-11");
		expect(button.className).toContain("text-cat-lavender-700");
		// The hit target is large; the visible circle stays small.
		expect(button.className).not.toContain("border-2");
		const circle = button.querySelector("[data-testid='my-work-done-circle']");
		expect(circle?.className).toContain("h-5 w-5");
		expect(circle?.className).toContain("border-2");
		expect(button.parentElement?.className).toBe(TOGGLE_SLOT);
	});

	it("stays enabled when only Done is unavailable", () => {
		render(
			<MyWorkDoneToggle
				inProgress={inProgress}
				controller={controller({ disabledReason: "Not mapped." })}
				group="backlog"
			/>,
		);
		const button = screen.getByRole("button", { name: "Change status" });
		expect((button as HTMLButtonElement).disabled).toBe(false);
	});

	it("shows a spinner while in flight", () => {
		render(
			<MyWorkDoneToggle
				inProgress={inProgress}
				controller={controller({ inFlight: true })}
				group="started"
			/>,
		);
		const button = screen.getByRole("button", { name: "Change status" });
		expect(button.getAttribute("aria-busy")).toBe("true");
		expect((button as HTMLButtonElement).disabled).toBe(true);
		expect(button.querySelector(".animate-spin")).toBeTruthy();
	});

	it("draws the check only while celebrating", () => {
		const { rerender } = render(
			<MyWorkDoneToggle
				inProgress={inProgress}
				controller={controller({ completed: true, hideButton: true })}
				group="completed"
				celebrating
			/>,
		);
		expect(screen.queryByRole("button")).toBeNull();
		const check = screen.getByTestId("my-work-done-check");
		expect(check.getAttribute("class")).toContain("animate-check-draw");
		expect(check.getAttribute("class")).toContain(
			"motion-reduce:animate-check-fade",
		);
		const mark = check.parentElement?.parentElement;
		expect(mark?.className).toContain("bg-primary-600");
		expect(mark?.className).toContain("h-5 w-5");
		rerender(
			<MyWorkDoneToggle
				inProgress={inProgress}
				controller={controller({ completed: true, hideButton: true })}
				group="completed"
			/>,
		);
		expect(
			screen.getByTestId("my-work-done-check").getAttribute("class") ?? "",
		).not.toContain("animate-check-draw");
	});

	it("shows a static group mark for items terminal on load", () => {
		render(
			<MyWorkDoneToggle
				inProgress={inProgress}
				controller={controller({ hideButton: true })}
				group="canceled"
			/>,
		);
		expect(screen.queryByRole("button")).toBeNull();
		const mark = screen.getByTestId("my-work-status-static");
		expect(mark.className).toBe(TOGGLE_SLOT);
		expect(screen.queryByTestId("my-work-done-check")).toBeNull();
	});
});
