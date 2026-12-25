import { afterEach, describe, expect, it, vi } from "vitest";
import { startMilestoneNotice } from "./milestoneNotice";

afterEach(() => {
	document.body.innerHTML = "";
});

describe("startMilestoneNotice (real Driver.js)", () => {
	function setup() {
		document.body.innerHTML =
			'<button data-tour="add-phase">Add phase</button>';
		const handlers = { onConvert: vi.fn(), onDismiss: vi.fn() };
		const tour = startMilestoneNotice(handlers);
		return { handlers, tour };
	}
	const popover = () =>
		document.querySelector(".driver-popover") as HTMLElement;

	it("explains and offers the conversion", () => {
		const { tour } = setup();
		expect(popover().textContent).toContain("Milestones are no longer used");
		expect(popover().textContent).toContain("please convert it into a phase");
		const button = popover().querySelector(".driver-popover-next-btn");
		expect(button?.textContent).toBe("Convert to phases");
		tour.destroy();
	});

	it("calls onConvert from the button and onDismiss from the close button", () => {
		const first = setup();
		(
			popover().querySelector(".driver-popover-next-btn") as HTMLElement
		).click();
		expect(first.handlers.onConvert).toHaveBeenCalledTimes(1);
		expect(first.handlers.onDismiss).not.toHaveBeenCalled();

		const second = setup();
		(
			popover().querySelector(".driver-popover-close-btn") as HTMLElement
		).click();
		expect(second.handlers.onDismiss).toHaveBeenCalledTimes(1);
		expect(second.handlers.onConvert).not.toHaveBeenCalled();
	});
});
