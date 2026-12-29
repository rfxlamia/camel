import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GanttDragArea } from "./GanttFeatureDrag";
import { GanttFeatureItem, GanttFeatureRow } from "./GanttFeatures";

/** The column width without a measured container. */
const COLUMN = 48;
const HANDLE = 10;

/** Places a bar and its handles by the columns in the bar's own style. */
function rectOf(this: Element): DOMRect {
	const bar = this.closest<HTMLElement>("[data-gantt-feature]");
	const columns = (value = "") =>
		Number(/\* (-?[\d.]+)\)/.exec(value)?.[1] ?? 0) * COLUMN;
	const left = columns(bar?.style.left);
	const width = columns(bar?.style.width);
	const edge = this.getAttribute("data-resize-edge");
	if (edge === "end") return new DOMRect(left + width - HANDLE, 0, HANDLE, 24);
	if (edge === "start") return new DOMRect(left, 0, HANDLE, 24);
	return new DOMRect(left, 0, width, 24);
}

beforeEach(() => {
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
		rectOf,
	);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

/**
 * Drags by whole days while something on the page changes on the way, such as
 * a notice that goes away. The bar has followed the pointer by then.
 */
async function dragPastAChange(target: Element, days: number) {
	const to = (x: number) =>
		act(async () => {
			fireEvent.mouseMove(document, { clientX: 100 + x, clientY: 10 });
		});
	await act(async () => {
		fireEvent.mouseDown(target, { button: 0, clientX: 100, clientY: 10 });
	});
	await to(Math.sign(days) * 10);
	await to(days * COLUMN);
	const notice = document.createElement("p");
	await act(async () => {
		document.body.append(notice);
	});
	await to(days * COLUMN + 1);
	await act(async () => {
		fireEvent.mouseUp(document, { clientX: 100 + days * COLUMN + 1 });
	});
	notice.remove();
}

it.each([
	["the end of a one-day bar", "gantt-bar-end-handle", "end", 3],
	["the start of a one-day bar", "gantt-bar-start-handle", "start", -2],
	["a whole bar", null, "move", 2],
] as const)("keeps every dragged day of %s when the page changes on the way (#653)", async (_what, handle, mode, days) => {
	const onMove = vi.fn();
	render(
		<GanttDragArea onMove={onMove}>
			<GanttFeatureRow>
				<GanttFeatureItem
					id="T-1"
					start="1970-01-05"
					end="1970-01-05"
					label="T-1"
					onOpen={() => undefined}
				/>
			</GanttFeatureRow>
		</GanttDragArea>,
	);
	await dragPastAChange(
		handle ? screen.getByTestId(handle) : screen.getByRole("button"),
		days,
	);
	expect(onMove.mock.calls).toEqual([["T-1", mode, days]]);
});
