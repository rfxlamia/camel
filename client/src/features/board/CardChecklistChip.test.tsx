import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChecklistItem } from "../checklist";
import { CardChecklistChip } from "./CardChecklistChip";

const apiMocks = vi.hoisted(() => ({
	listChecklistItems: vi.fn(),
	updateChecklistItem: vi.fn(),
}));

vi.mock("../../api", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../api")>();
	return { ...actual, api: { ...actual.api, ...apiMocks } };
});

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));

const item = (id: number, title: string, done: boolean): ChecklistItem => ({
	id,
	cardId: 41,
	title,
	done,
	position: id,
	createdAt: "",
});

const ITEMS = [item(1, "Draft", true), item(2, "Review", false)];

async function flush() {
	await act(async () => {
		await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
	});
}

function renderChip(
	checklist = { done: 1, total: 2 },
	parent: { onClick?: () => void; onPointerDown?: () => void } = {},
) {
	return render(
		<div onClick={parent.onClick} onPointerDown={parent.onPointerDown}>
			<CardChecklistChip cardId={41} checklist={checklist} editable />
		</div>,
	);
}

const segments = () =>
	Array.from(screen.getByTestId("checklist-bar").children) as HTMLElement[];

describe("CardChecklistChip", () => {
	beforeEach(() => {
		apiMocks.listChecklistItems.mockReset();
		apiMocks.updateChecklistItem.mockReset();
		apiMocks.listChecklistItems.mockResolvedValue({ items: ITEMS });
	});
	afterEach(() => cleanup());

	it("draws one segment per item, filled for done ones", () => {
		render(<CardChecklistChip cardId={41} checklist={{ done: 2, total: 5 }} />);
		const face = screen.getByRole("img", { name: "Checklist: 2 of 5 done" });
		expect(face.textContent).toBe("2/5");
		expect(segments()).toHaveLength(5);
		expect(segments().filter((s) => s.dataset.done)).toHaveLength(2);
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("uses one continuous bar for long checklists", () => {
		render(
			<CardChecklistChip cardId={41} checklist={{ done: 3, total: 12 }} />,
		);
		expect(segments()).toHaveLength(1);
		expect(segments()[0].style.width).toBe("25%");
	});

	it("opens the item list without reaching the card's handlers", async () => {
		const parent = { onClick: vi.fn(), onPointerDown: vi.fn() };
		renderChip(undefined, parent);
		const chip = screen.getByRole("button", { name: "Checklist: 1 of 2 done" });
		fireEvent.pointerDown(chip);
		fireEvent.click(chip);
		expect(screen.getByRole("dialog", { name: "Checklist" })).toBeTruthy();
		expect(parent.onClick).not.toHaveBeenCalled();
		expect(parent.onPointerDown).not.toHaveBeenCalled();
		await flush();
		expect(apiMocks.listChecklistItems).toHaveBeenCalledWith(7, 41);
		const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
		expect(boxes.map((b) => b.checked)).toEqual([true, false]);
		await flush();
		expect(document.activeElement).toBe(boxes[0]);
	});

	it("saves a toggle and moves the bar at once", async () => {
		apiMocks.updateChecklistItem.mockResolvedValue(item(2, "Review", true));
		renderChip();
		fireEvent.click(screen.getByRole("button", { name: /Checklist/ }));
		await flush();
		await act(async () => {
			fireEvent.click(screen.getByRole("checkbox", { name: "Review" }));
		});
		expect(apiMocks.updateChecklistItem).toHaveBeenCalledWith(7, 41, 2, {
			done: true,
		});
		expect(
			(screen.getByRole("checkbox", { name: "Review" }) as HTMLInputElement)
				.checked,
		).toBe(true);
		expect(
			screen.getByRole("button", { name: "Checklist: 2 of 2 done" }),
		).toBeTruthy();
	});

	it("reverts a toggle the server rejects", async () => {
		apiMocks.updateChecklistItem.mockRejectedValue(new Error("boom"));
		renderChip();
		fireEvent.click(screen.getByRole("button", { name: /Checklist/ }));
		await flush();
		await act(async () => {
			fireEvent.click(screen.getByRole("checkbox", { name: "Review" }));
		});
		expect(
			(screen.getByRole("checkbox", { name: "Review" }) as HTMLInputElement)
				.checked,
		).toBe(false);
		expect(screen.getByRole("alert").textContent).toBe(
			"Couldn't update the checklist. Try again.",
		);
		expect(
			screen.getByRole("button", { name: "Checklist: 1 of 2 done" }),
		).toBeTruthy();
	});

	it("ignores a list fetched before a toggle", async () => {
		let resolveReload: (v: { items: ChecklistItem[] }) => void = () => {};
		apiMocks.updateChecklistItem.mockResolvedValue(item(2, "Review", true));
		const view = renderChip();
		fireEvent.click(screen.getByRole("button", { name: /Checklist/ }));
		await flush();
		// A refresh from elsewhere starts a reload that will answer late.
		apiMocks.listChecklistItems.mockImplementation(
			() => new Promise((resolve) => (resolveReload = resolve)),
		);
		view.rerender(
			<div>
				<CardChecklistChip
					cardId={41}
					checklist={{ done: 0, total: 2 }}
					editable
				/>
			</div>,
		);
		await act(async () => {
			fireEvent.click(screen.getByRole("checkbox", { name: "Review" }));
		});
		await act(async () => {
			resolveReload({ items: ITEMS });
		});
		expect(
			(screen.getByRole("checkbox", { name: "Review" }) as HTMLInputElement)
				.checked,
		).toBe(true);
	});

	it("closes on Escape and returns focus to the chip", async () => {
		renderChip();
		const chip = screen.getByRole("button", { name: /Checklist/ });
		fireEvent.click(chip);
		await flush();
		fireEvent.keyDown(document, { key: "Escape" });
		expect(screen.queryByRole("dialog")).toBeNull();
		await flush();
		expect(document.activeElement).toBe(chip);
	});

	it("offers a retry when the list fails to load", async () => {
		apiMocks.listChecklistItems.mockRejectedValueOnce(new Error("down"));
		renderChip();
		fireEvent.click(screen.getByRole("button", { name: /Checklist/ }));
		await flush();
		expect(screen.getByText("Couldn't load the checklist.")).toBeTruthy();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		});
		expect(screen.getAllByRole("checkbox")).toHaveLength(2);
	});
});
