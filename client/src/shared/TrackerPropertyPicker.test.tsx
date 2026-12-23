import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TrackerPropertyPicker } from "./TrackerPropertyPicker";

const options = [
	{ id: "status", label: "Status", selected: true },
	{ id: "project", label: "Project", selected: false },
	{ id: "priority", label: "Priority", selected: false },
];

const heightDescriptor = Object.getOwnPropertyDescriptor(window, "innerHeight");

afterEach(() => {
	cleanup();
	if (heightDescriptor)
		Object.defineProperty(window, "innerHeight", heightDescriptor);
	vi.restoreAllMocks();
});

function renderPicker(fitViewport?: boolean, inFlow?: boolean) {
	return render(
		<TrackerPropertyPicker
			placeholder="Group by"
			triggerLabel="Group by: Status"
			value="Group by: Status"
			icon={null}
			searchPlaceholder="Group by…"
			options={options}
			open
			onOpenChange={vi.fn()}
			onSelect={vi.fn()}
			{...(fitViewport ? { fitViewport } : {})}
			{...(inFlow ? { inFlow } : {})}
		/>,
	);
}

function panelOf() {
	return screen.getByRole("listbox", { name: "Group by" }).parentElement!;
}

describe("TrackerPropertyPicker fitViewport (#253)", () => {
	it("limits the chip panel to the space below the trigger in a short viewport", () => {
		Object.defineProperty(window, "innerHeight", {
			configurable: true,
			value: 350,
		});
		vi.spyOn(
			HTMLButtonElement.prototype,
			"getBoundingClientRect",
		).mockReturnValue(
			DOMRect.fromRect({ x: 16, y: 176, width: 160, height: 44 }),
		);

		renderPicker(true);

		const panel = panelOf();
		expect(panel.className).toContain("top-full");
		const maxHeight = Number.parseFloat(panel.style.maxHeight);
		expect(maxHeight).toBeGreaterThan(0);
		expect(maxHeight).toBeLessThanOrEqual(350 - 220 - 8 - 6);
		expect(
			screen.getByRole("listbox", { name: "Group by" }).className,
		).toContain("min-h-0");
	});

	it("leaves other chip pickers as they were", () => {
		renderPicker();

		const panel = panelOf();
		expect(panel.className).toContain("top-full");
		expect(panel.style.maxHeight).toBe("");
	});
});

describe("TrackerPropertyPicker search field (#253)", () => {
	it("keeps a visible label while typing and shows a focus outline", () => {
		renderPicker();

		const visibleLabel = screen.getByText("Group by", {
			selector: "label span",
		});
		const input = screen.getByRole("combobox", { name: "Group by…" });
		expect(visibleLabel.closest("label")?.contains(input)).toBe(true);
		// #362: the search is the shared compact field; focus shows the shared
		// border and halo (Apple keeps its focus-visible outline on top).
		const cls = input.className.split(" ");
		expect(cls).toContain("not-aria-invalid:focus:border-focus");
		expect(cls).toContain("not-aria-invalid:focus:shadow-focus");
	});
});

describe("TrackerPropertyPicker inFlow (#253)", () => {
	let scrollIntoView: ReturnType<typeof vi.fn>;

	afterEach(() => {
		Reflect.deleteProperty(Element.prototype, "scrollIntoView");
	});

	function stubScroll() {
		scrollIntoView = vi.fn();
		Element.prototype.scrollIntoView =
			scrollIntoView as unknown as Element["scrollIntoView"];
	}

	it("opens the chip panel in the page flow and scrolls it into view", () => {
		stubScroll();

		renderPicker(false, true);

		const panel = panelOf();
		expect(panel.className).not.toContain("absolute");
		expect(panel.className).toContain("relative");
		expect(panel.className).toContain("w-full");
		expect(panel.className).not.toContain("w-60");
		expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
	});

	it("keeps other chip panels floating without scrolling them", () => {
		stubScroll();

		renderPicker();

		expect(panelOf().className).toContain("absolute");
		expect(scrollIntoView).not.toHaveBeenCalled();
	});
});

describe("TrackerPropertyPicker Escape (#253)", () => {
	it("marks Escape as handled so the surrounding panel stays open", () => {
		const onOpenChange = vi.fn();
		render(
			<TrackerPropertyPicker
				placeholder="Labels"
				triggerLabel="Labels"
				icon={null}
				searchPlaceholder="Change or add labels…"
				options={options}
				open
				onOpenChange={onOpenChange}
				onSelect={vi.fn()}
			/>,
		);

		const notCancelled = fireEvent.keyDown(
			screen.getByRole("combobox", { name: "Change or add labels…" }),
			{ key: "Escape" },
		);

		expect(notCancelled).toBe(false);
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});
});

describe("TrackerPropertyPicker shared shapes (#362)", () => {
	it("uses the compact shared field for its search", () => {
		renderPicker();
		const input = screen.getByRole("combobox", { name: "Group by…" });
		const cls = input.className.split(" ");
		expect(cls).toContain("rounded-field");
		expect(cls).toContain("h-9");
		expect(cls).not.toContain("border-b");
	});

	it.each([
		["default", undefined],
		["compact", "compact"],
		["row", "row"],
	] as const)("gives the %s chip trigger the theme chip radius", (_, size) => {
		render(
			<TrackerPropertyPicker
				placeholder="Priority"
				triggerLabel="Priority"
				value="High"
				icon={null}
				searchPlaceholder="Priority…"
				options={options}
				open={false}
				onOpenChange={vi.fn()}
				onSelect={vi.fn()}
				{...(size ? { size } : {})}
			/>,
		);
		const cls = screen
			.getByRole("button", { name: "Priority" })
			.className.split(" ");
		expect(cls).toContain("rounded-chip");
		expect(cls).not.toContain("rounded-full");
	});

	it("leaves the icon-only inline trigger as it is", () => {
		render(
			<TrackerPropertyPicker
				placeholder="Priority"
				triggerLabel="Priority"
				icon={null}
				searchPlaceholder="Priority…"
				options={options}
				open={false}
				onOpenChange={vi.fn()}
				onSelect={vi.fn()}
				variant="inline"
			/>,
		);
		const cls = screen
			.getByRole("button", { name: "Priority" })
			.className.split(" ");
		expect(cls).toContain("rounded-md");
		expect(cls).not.toContain("rounded-chip");
	});
});

describe("TrackerPropertyPicker number shortcuts", () => {
	function press2(props: { numberKeys?: boolean }) {
		const onSelect = vi.fn();
		render(
			<TrackerPropertyPicker
				placeholder="Group by"
				icon={null}
				searchPlaceholder="Group by…"
				options={options}
				open
				onOpenChange={vi.fn()}
				onSelect={onSelect}
				{...props}
			/>,
		);
		const texts = screen.getAllByRole("option").map((o) => o.textContent);
		const typed = fireEvent.keyDown(screen.getByRole("combobox"), { key: "2" });
		return { onSelect, texts, typed };
	}

	it("picks an option by its shown number in an empty search", () => {
		const { onSelect, texts, typed } = press2({});
		expect(texts).toEqual(["Status1", "Project2", "Priority3"]);
		expect(onSelect).toHaveBeenCalledWith("project");
		expect(typed).toBe(false);
	});

	it("leaves digits to the search when turned off", () => {
		const { onSelect, texts, typed } = press2({ numberKeys: false });
		expect(texts).toEqual(["Status", "Project", "Priority"]);
		expect(onSelect).not.toHaveBeenCalled();
		expect(typed).toBe(true);
	});
});
