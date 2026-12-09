// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddCardChecklistPopover } from "./AddCardChecklistPopover";
import { CREATE_CHECKLIST_MAX_ITEMS } from "./addCardDetailLimits";

function Harness({
	initial = [],
	onClose = vi.fn(),
}: {
	initial?: string[];
	onClose?: () => void;
}) {
	const anchorRef = createRef<HTMLDivElement>();
	const [items, setItems] = useState(initial);
	const [draft, setDraft] = useState("");
	return (
		<>
			<div ref={anchorRef} />
			<button type="button">Outside</button>
			<AddCardChecklistPopover
				open
				anchorRef={anchorRef}
				items={items}
				draft={draft}
				onDraftChange={setDraft}
				onAdd={(title) => setItems((current) => [...current, title])}
				onRemove={(index) =>
					setItems((current) => current.filter((_, i) => i !== index))
				}
				onClose={onClose}
			/>
			<pre data-testid="items">{JSON.stringify(items)}</pre>
		</>
	);
}

const input = () =>
	screen.getByRole("textbox", {
		name: "New checklist item",
	}) as HTMLInputElement;
const items = () => JSON.parse(screen.getByTestId("items").textContent ?? "[]");

function type(value: string) {
	fireEvent.change(input(), { target: { value } });
	fireEvent.keyDown(input(), { key: "Enter" });
}

describe("AddCardChecklistPopover", () => {
	afterEach(() => cleanup());

	it("adds trimmed items on Enter, ignores blanks and clears the input", () => {
		render(<Harness />);
		type("  Write tests ");
		type("   ");
		type("Ship");
		expect(items()).toEqual(["Write tests", "Ship"]);
		expect(input().value).toBe("");
		expect(
			screen
				.getByRole("list", { name: "Checklist items" })
				.querySelectorAll("li"),
		).toHaveLength(2);
	});

	it("ignores Enter while an IME composition is active", () => {
		render(<Harness />);
		fireEvent.change(input(), { target: { value: "かな" } });
		expect(
			fireEvent.keyDown(input(), { key: "Enter", isComposing: true }),
		).toBe(true);
		expect(fireEvent.keyDown(input(), { key: "Enter", keyCode: 229 })).toBe(
			true,
		);
		fireEvent.compositionStart(input());
		expect(fireEvent.keyDown(input(), { key: "Enter" })).toBe(true);
		expect(items()).toEqual([]);
		fireEvent.compositionEnd(input());
		fireEvent.keyDown(input(), { key: "Enter" });
		expect(items()).toEqual(["かな"]);
	});

	it("removes an item and returns focus to the input", () => {
		render(<Harness initial={["A", "B"]} />);
		fireEvent.click(
			screen.getByRole("button", { name: "Remove checklist item: A" }),
		);
		expect(items()).toEqual(["B"]);
		expect(document.activeElement).toBe(input());
	});

	it.each([
		[
			"Done",
			() => fireEvent.click(screen.getByRole("button", { name: "Done" })),
		],
		["Escape", () => fireEvent.keyDown(input(), { key: "Escape" })],
		[
			"outside click",
			() =>
				fireEvent.mouseDown(screen.getByRole("button", { name: "Outside" })),
		],
	])("commits a pending draft on %s", (_reason, close) => {
		const onClose = vi.fn();
		render(<Harness onClose={onClose} />);
		fireEvent.change(input(), { target: { value: " Ship " } });
		close();
		expect(items()).toEqual(["Ship"]);
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("goes read-only at the cap but keeps focus, and recovers after a remove", () => {
		const full = Array.from(
			{ length: CREATE_CHECKLIST_MAX_ITEMS },
			(_, i) => `Item ${i}`,
		);
		render(<Harness initial={full} />);
		input().focus();
		fireEvent.change(input(), { target: { value: "One more" } });
		fireEvent.keyDown(input(), { key: "Enter" });
		expect(items()).toHaveLength(CREATE_CHECKLIST_MAX_ITEMS);
		expect(input().readOnly).toBe(true);
		expect(input().getAttribute("aria-disabled")).toBe("true");
		expect(input().hasAttribute("disabled")).toBe(false);
		expect(document.activeElement).toBe(input());
		expect(screen.getByRole("status").textContent).toContain("Max 50 items");

		fireEvent.click(
			screen.getByRole("button", { name: "Remove checklist item: Item 0" }),
		);
		expect(input().readOnly).toBe(false);
	});
});
