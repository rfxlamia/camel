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
import { CardPriorityChip } from "./CardPriorityChip";

const catalogState = vi.hoisted(() => ({
	current: null as unknown as TaskMetadataCatalogs,
}));

vi.mock("../../shared/TaskMetadataCatalogProvider", () => ({
	useTaskMetadataCatalogs: () => catalogState.current,
}));

const vocab = (
	id: number,
	name: string,
	position: number,
): TrackerVocabulary => ({
	id,
	kind: "priority",
	name,
	position,
	colour: "#e5484d",
});

const HIGH = vocab(12, "High", 3);
const PRIORITIES = [HIGH, vocab(10, "Low", 1), vocab(11, "Medium", 2)];
const LEGACY = vocab(99, "Legacy urgent", 9);

function setCatalog(priority: TaskMetadataCatalogs["priority"]) {
	catalogState.current = {
		assignee: { status: "loading" },
		priority,
		label: { status: "loading" },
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
	priority: TrackerVocabulary | null = null,
	parent: {
		onClick?: () => void;
		onKeyDown?: () => void;
		onPointerDown?: () => void;
	} = {},
) {
	const onChange = vi.fn().mockResolvedValue("saved");
	const view = render(
		<div
			onClick={parent.onClick}
			onKeyDown={parent.onKeyDown}
			onPointerDown={parent.onPointerDown}
		>
			<CardPriorityChip priority={priority} onChange={onChange} />
		</div>,
	);
	return { onChange, view };
}

function openChip(name: string) {
	const chip = screen.getByRole("button", { name });
	fireEvent.click(chip);
	return chip;
}

const option = (name: RegExp) => screen.getByRole("option", { name });

describe("CardPriorityChip", () => {
	beforeEach(() => setCatalog({ status: "ready", items: [...PRIORITIES] }));
	afterEach(() => cleanup());

	it("renders read-only chips without a button", () => {
		render(<CardPriorityChip priority={null} />);
		expect(screen.getByText("No priority")).toBeTruthy();
		cleanup();
		render(<CardPriorityChip priority={HIGH} />);
		expect(screen.getByText("High")).toBeTruthy();
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("names the interactive chip by its priority", () => {
		renderChip(HIGH);
		expect(screen.getByRole("button", { name: "Priority: High" })).toBeTruthy();
		cleanup();
		renderChip();
		const empty = screen.getByRole("button", { name: "Priority: none" });
		expect(empty.textContent).toContain("No priority");
	});

	it("opens without reaching the card's handlers", () => {
		const parent = {
			onClick: vi.fn(),
			onKeyDown: vi.fn(),
			onPointerDown: vi.fn(),
		};
		renderChip(null, parent);
		const chip = screen.getByRole("button", { name: "Priority: none" });
		fireEvent.pointerDown(chip);
		fireEvent.keyDown(chip, { key: " " });
		fireEvent.click(chip);
		expect(screen.getByRole("dialog", { name: "Priority" })).toBeTruthy();
		expect(parent.onClick).not.toHaveBeenCalled();
		expect(parent.onKeyDown).not.toHaveBeenCalled();
		expect(parent.onPointerDown).not.toHaveBeenCalled();
	});

	it("lists No priority first, then priorities by position", () => {
		renderChip();
		openChip("Priority: none");
		const names = screen
			.getAllByRole("option")
			.map((o) => o.textContent?.replace(/\d+$/, ""));
		expect(names).toEqual(["No priority", "Low", "Medium", "High"]);
		expect(option(/No priority/).getAttribute("aria-selected")).toBe("true");
	});

	it("saves a picked priority at once and returns focus to the chip", async () => {
		const { onChange } = renderChip();
		const chip = openChip("Priority: none");
		await act(async () => {
			fireEvent.click(option(/Medium/));
		});
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenCalledWith(11);
		expect(screen.queryByRole("dialog")).toBeNull();
		await flushFrames();
		expect(document.activeElement).toBe(chip);
	});

	it("clears the priority with No priority", async () => {
		const { onChange } = renderChip(HIGH);
		openChip("Priority: High");
		await act(async () => {
			fireEvent.click(option(/No priority/));
		});
		expect(onChange).toHaveBeenCalledWith(null);
	});

	it("closes without saving when the current priority is picked", async () => {
		const { onChange } = renderChip(HIGH);
		openChip("Priority: High");
		await act(async () => {
			fireEvent.click(option(/High/));
		});
		expect(onChange).not.toHaveBeenCalled();
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it.each([
		["Escape", () => fireEvent.keyDown(document, { key: "Escape" })],
		["an outside press", () => fireEvent.mouseDown(document.body)],
		[
			"the X button",
			() =>
				fireEvent.click(screen.getByRole("button", { name: "Close priority" })),
		],
	])("closes without saving on %s", async (_how, close) => {
		const { onChange } = renderChip(HIGH);
		openChip("Priority: High");
		await act(async () => {
			close();
		});
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(onChange).not.toHaveBeenCalled();
	});

	it("picks with the keyboard", async () => {
		const { onChange } = renderChip();
		openChip("Priority: none");
		const search = screen.getByRole("combobox", { name: "Set priority" });
		await flushFrames();
		expect(document.activeElement).toBe(search);
		fireEvent.keyDown(search, { key: "ArrowDown" });
		await act(async () => {
			fireEvent.keyDown(search, { key: "Enter" });
		});
		expect(onChange).toHaveBeenCalledWith(10);
	});

	it("keeps a current priority the catalog no longer lists", () => {
		renderChip(LEGACY);
		openChip("Priority: Legacy urgent");
		expect(option(/Legacy urgent/).getAttribute("aria-selected")).toBe("true");
	});

	it("shows loading, failed and empty catalog states", () => {
		setCatalog({ status: "loading" });
		renderChip();
		openChip("Priority: none");
		expect(screen.getByText("Loading priorities…")).toBeTruthy();
		cleanup();

		setCatalog({ status: "failed", error: "boom" });
		renderChip();
		openChip("Priority: none");
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(catalogState.current.retry).toHaveBeenCalledWith("priority");
		cleanup();

		setCatalog({ status: "empty" });
		renderChip();
		openChip("Priority: none");
		expect(
			screen.getByText("No priorities in this workspace yet."),
		).toBeTruthy();
	});

	it("shows the refreshed priority once the save lands", async () => {
		const { onChange, view } = renderChip();
		const chip = openChip("Priority: none");
		await act(async () => {
			fireEvent.click(option(/Low/));
		});
		view.rerender(
			<div>
				<CardPriorityChip priority={PRIORITIES[1]} onChange={onChange} />
			</div>,
		);
		expect(chip.getAttribute("aria-label")).toBe("Priority: Low");
		expect(chip.hasAttribute("aria-disabled")).toBe(false);
	});
});
