import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import type { TrackerVocabulary } from "../../types";
import { CardLabelsChip } from "./CardLabelsChip";

const catalogState = vi.hoisted(() => ({
	current: null as unknown as TaskMetadataCatalogs,
}));

vi.mock("../../shared/TaskMetadataCatalogProvider", () => ({
	useTaskMetadataCatalogs: () => catalogState.current,
}));

const label = (
	id: number,
	name: string,
	position: number,
): TrackerVocabulary => ({
	id,
	kind: "label",
	name,
	position,
	colour: "#4f8df7",
});

const BUG = label(1, "Bug", 1);
const FEATURE = label(2, "Feature", 2);
const DOCS = label(3, "Docs", 3);
const LEGACY = label(9, "Old tag", 9);

function setCatalog(entry: TaskMetadataCatalogs["label"]) {
	catalogState.current = {
		assignee: { status: "loading" },
		priority: { status: "loading" },
		label: entry,
		status: { status: "loading" },
		project: { status: "loading" },
		retry: vi.fn(),
	};
}

async function flushFrames() {
	await act(async () => {
		await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
	});
}

function renderChip(
	labels: TrackerVocabulary[] = [],
	parent: {
		onClick?: () => void;
		onKeyDown?: () => void;
		onPointerDown?: () => void;
	} = {},
) {
	const onChange = vi.fn().mockResolvedValue("saved");
	render(
		<div
			onClick={parent.onClick}
			onKeyDown={parent.onKeyDown}
			onPointerDown={parent.onPointerDown}
		>
			<CardLabelsChip labels={labels} onChange={onChange} />
		</div>,
	);
	return { onChange };
}

function openChip(name: string) {
	const chip = screen.getByRole("button", { name });
	fireEvent.click(chip);
	return chip;
}

const option = (name: RegExp) => screen.getByRole("option", { name });

describe("CardLabelsChip", () => {
	beforeEach(() =>
		setCatalog({ status: "ready", items: [DOCS, BUG, FEATURE] }),
	);
	afterEach(() => cleanup());

	describe("static", () => {
		it("shows a muted No labels chip without a button", () => {
			render(<CardLabelsChip labels={[]} />);
			expect(screen.getByText("No labels")).toBeTruthy();
			expect(screen.queryByRole("button")).toBeNull();
		});

		it("shows the label pills", () => {
			render(<CardLabelsChip labels={[BUG, FEATURE]} />);
			expect(screen.getByText("Bug")).toBeTruthy();
			expect(screen.getByText("Feature")).toBeTruthy();
			expect(screen.queryByRole("button")).toBeNull();
		});
	});

	it("names the interactive chip by its labels", () => {
		renderChip([BUG, FEATURE]);
		expect(
			screen.getByRole("button", { name: "Labels: Bug, Feature" }),
		).toBeTruthy();
		cleanup();
		renderChip();
		const empty = screen.getByRole("button", { name: "Labels: none" });
		expect(empty.textContent).toContain("Add label");
	});

	it("opens without reaching the card's handlers", () => {
		const parent = {
			onClick: vi.fn(),
			onKeyDown: vi.fn(),
			onPointerDown: vi.fn(),
		};
		renderChip([], parent);
		const chip = screen.getByRole("button", { name: "Labels: none" });
		fireEvent.pointerDown(chip);
		fireEvent.keyDown(chip, { key: " " });
		fireEvent.click(chip);
		expect(screen.getByRole("dialog", { name: "Labels" })).toBeTruthy();
		expect(parent.onClick).not.toHaveBeenCalled();
		expect(parent.onKeyDown).not.toHaveBeenCalled();
		expect(parent.onPointerDown).not.toHaveBeenCalled();
	});

	it("lists labels by position and focuses the search", async () => {
		renderChip([BUG]);
		openChip("Labels: Bug");
		const names = screen
			.getAllByRole("option")
			.map((o) => o.textContent?.replace(/\d+$/, ""));
		expect(names).toEqual(["Bug", "Feature", "Docs"]);
		expect(option(/Bug/).getAttribute("aria-selected")).toBe("true");
		await flushFrames();
		expect(document.activeElement).toBe(
			screen.getByRole("combobox", { name: "Search labels" }),
		);
	});

	it("saves each toggle at once and stays open", async () => {
		const { onChange } = renderChip([BUG]);
		const chip = openChip("Labels: Bug");
		fireEvent.click(option(/Feature/));
		expect(onChange).toHaveBeenCalledWith([1, 2]);
		expect(option(/Feature/).getAttribute("aria-selected")).toBe("true");
		// The chip keeps naming the saved labels until the refresh lands.
		expect(chip.getAttribute("aria-label")).toBe("Labels: Bug");
		await act(async () => {});
		expect(screen.getByRole("dialog", { name: "Labels" })).toBeTruthy();
	});

	it("queues a toggle made while a save is in flight", async () => {
		let resolveSave: (value: string) => void = () => {};
		const onChange = vi.fn(
			() =>
				new Promise<string>((resolve) => {
					resolveSave = resolve;
				}),
		);
		const view = render(<CardLabelsChip labels={[BUG]} onChange={onChange} />);
		openChip("Labels: Bug");
		fireEvent.click(option(/Feature/));
		fireEvent.click(option(/Docs/));
		expect(onChange).toHaveBeenCalledTimes(1);
		await act(async () => {
			resolveSave("saved");
			await Promise.resolve();
			view.rerender(
				<CardLabelsChip labels={[BUG, FEATURE]} onChange={onChange} />,
			);
		});
		expect(onChange).toHaveBeenCalledTimes(2);
		expect(onChange).toHaveBeenLastCalledWith([1, 2, 3]);
	});

	it.each([
		["Escape", () => fireEvent.keyDown(document, { key: "Escape" }), true],
		[
			"the X button",
			() =>
				fireEvent.click(screen.getByRole("button", { name: "Close labels" })),
			true,
		],
		["an outside press", () => fireEvent.mouseDown(document.body), false],
	])("closes on %s without another save", async (_how, close, focusesChip) => {
		const { onChange } = renderChip();
		const chip = openChip("Labels: none");
		await act(async () => {
			fireEvent.click(option(/Bug/));
		});
		await act(async () => {
			close();
		});
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(onChange).toHaveBeenCalledTimes(1);
		await flushFrames();
		expect(document.activeElement === chip).toBe(focusesChip);
	});

	it("toggles with the keyboard", async () => {
		const { onChange } = renderChip();
		openChip("Labels: none");
		const search = screen.getByRole("combobox", { name: "Search labels" });
		fireEvent.keyDown(search, { key: "ArrowDown" });
		await act(async () => {
			fireEvent.keyDown(search, { key: "Enter" });
		});
		expect(onChange).toHaveBeenCalledWith([2]);
	});

	it("keeps a card label the catalog no longer lists", () => {
		renderChip([LEGACY]);
		openChip("Labels: Old tag");
		expect(option(/Old tag/).getAttribute("aria-selected")).toBe("true");
	});

	it("still lists the card's labels when the catalog is empty", () => {
		setCatalog({ status: "empty" });
		renderChip([LEGACY]);
		openChip("Labels: Old tag");
		expect(option(/Old tag/)).toBeTruthy();
	});

	it("shows loading, failed and empty catalog states", () => {
		setCatalog({ status: "loading" });
		renderChip();
		openChip("Labels: none");
		expect(screen.getByText("Loading labels…")).toBeTruthy();
		cleanup();

		setCatalog({ status: "failed", error: "boom" });
		renderChip();
		openChip("Labels: none");
		expect(screen.getByText("Couldn't load labels.")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(catalogState.current.retry).toHaveBeenCalledWith("label");
		cleanup();

		setCatalog({ status: "empty" });
		renderChip();
		openChip("Labels: none");
		expect(screen.getByText("No labels in this workspace yet.")).toBeTruthy();
	});
});
