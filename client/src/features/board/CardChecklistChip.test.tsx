import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	newestCardVersion,
	noteCardWrite,
	resetCardVersions,
} from "../../shared/cardVersionRegistry";
import type { ChecklistItem } from "../checklist";
import { CardChecklistChip } from "./CardChecklistChip";

const apiMocks = vi.hoisted(() => ({
	listChecklistItems: vi.fn(),
	updateChecklistItem: vi.fn(),
	addChecklistItem: vi.fn(),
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
			<CardChecklistChip
				cardId={41}
				cardVersion={3}
				checklist={checklist}
				editable
			/>
		</div>,
	);
}

const segments = () =>
	Array.from(screen.getByTestId("checklist-bar").children) as HTMLElement[];

describe("CardChecklistChip", () => {
	beforeEach(() => {
		apiMocks.listChecklistItems.mockReset();
		apiMocks.updateChecklistItem.mockReset();
		apiMocks.addChecklistItem.mockReset();
		apiMocks.listChecklistItems.mockResolvedValue({ items: ITEMS });
		resetCardVersions();
	});
	afterEach(() => cleanup());

	it("draws one segment per item, filled for done ones", () => {
		render(
			<CardChecklistChip
				cardId={41}
				cardVersion={3}
				checklist={{ done: 2, total: 5 }}
			/>,
		);
		const face = screen.getByRole("img", { name: "Checklist: 2 of 5 done" });
		expect(face.textContent).toBe("2/5");
		expect(segments()).toHaveLength(5);
		expect(segments().filter((s) => s.dataset.done)).toHaveLength(2);
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("uses one continuous bar for long checklists", () => {
		render(
			<CardChecklistChip
				cardId={41}
				cardVersion={3}
				checklist={{ done: 3, total: 12 }}
			/>,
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
		apiMocks.updateChecklistItem.mockResolvedValue({
			...item(2, "Review", true),
			cardVersion: 4,
		});
		renderChip();
		fireEvent.click(screen.getByRole("button", { name: /Checklist/ }));
		await flush();
		await act(async () => {
			fireEvent.click(screen.getByRole("checkbox", { name: "Review" }));
		});
		expect(apiMocks.updateChecklistItem).toHaveBeenCalledWith(
			7,
			41,
			2,
			{ done: true },
			3,
		);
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
		apiMocks.updateChecklistItem.mockResolvedValue({
			...item(2, "Review", true),
			cardVersion: 4,
		});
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
					cardVersion={3}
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

	describe("adding items", () => {
		const addField = () => screen.getByRole("textbox", { name: "Add an item" });

		it("shows only an icon on an empty card and focuses the add field", async () => {
			apiMocks.listChecklistItems.mockResolvedValue({ items: [] });
			renderChip({ done: 0, total: 0 });
			const chip = screen.getByRole("button", {
				name: "Checklist: no items, add one",
			});
			expect(chip.textContent).toBe("");
			expect(screen.queryByTestId("checklist-bar")).toBeNull();
			fireEvent.click(chip);
			await flush();
			expect(screen.getByText("No items yet.")).toBeTruthy();
			await flush();
			expect(document.activeElement).toBe(addField());
		});

		it("adds an item with Enter and keeps the popover open", async () => {
			apiMocks.addChecklistItem.mockResolvedValue({
				...item(3, "Ship", false),
				cardVersion: 4,
			});
			renderChip();
			fireEvent.click(screen.getByRole("button", { name: /Checklist/ }));
			await flush();
			fireEvent.change(addField(), { target: { value: "  Ship " } });
			await act(async () => {
				fireEvent.keyDown(addField(), { key: "Enter" });
			});
			expect(apiMocks.addChecklistItem).toHaveBeenCalledWith(7, 41, "Ship", 3);
			expect(screen.getByRole("checkbox", { name: "Ship" })).toBeTruthy();
			expect((addField() as HTMLInputElement).value).toBe("");
			expect(screen.getByRole("dialog", { name: "Checklist" })).toBeTruthy();
			expect(
				screen.getByRole("button", { name: "Checklist: 1 of 3 done" }),
			).toBeTruthy();
		});

		it("keeps the text and explains when the add fails", async () => {
			apiMocks.addChecklistItem.mockRejectedValue(new Error("boom"));
			renderChip();
			fireEvent.click(screen.getByRole("button", { name: /Checklist/ }));
			await flush();
			fireEvent.change(addField(), { target: { value: "Ship" } });
			await act(async () => {
				fireEvent.keyDown(addField(), { key: "Enter" });
			});
			expect((addField() as HTMLInputElement).value).toBe("Ship");
			expect(screen.getByRole("alert").textContent).toBe(
				"Couldn't add the item. Try again.",
			);
		});

		it("keeps the popover open when the first item's refresh lands", async () => {
			apiMocks.listChecklistItems.mockResolvedValue({ items: [] });
			apiMocks.addChecklistItem.mockResolvedValue({
				...item(3, "Ship", false),
				cardVersion: 4,
			});
			const view = renderChip({ done: 0, total: 0 });
			fireEvent.click(screen.getByRole("button", { name: /Checklist/ }));
			await flush();
			fireEvent.change(addField(), { target: { value: "Ship" } });
			await act(async () => {
				fireEvent.keyDown(addField(), { key: "Enter" });
			});
			apiMocks.listChecklistItems.mockResolvedValue({
				items: [item(3, "Ship", false)],
			});
			view.rerender(
				<div>
					<CardChecklistChip
						cardId={41}
						cardVersion={3}
						checklist={{ done: 0, total: 1 }}
						editable
					/>
				</div>,
			);
			await flush();
			expect(screen.getByRole("dialog", { name: "Checklist" })).toBeTruthy();
			expect(screen.getAllByRole("checkbox")).toHaveLength(1);
		});
	});

	describe("card version", () => {
		it("sends the version from the previous write with the next one", async () => {
			let resolveFirst: (v: unknown) => void = () => {};
			apiMocks.updateChecklistItem
				.mockImplementationOnce(
					() => new Promise((resolve) => (resolveFirst = resolve)),
				)
				.mockResolvedValueOnce({ ...item(1, "Draft", false), cardVersion: 5 });
			renderChip();
			fireEvent.click(screen.getByRole("button", { name: /Checklist/ }));
			await flush();
			fireEvent.click(screen.getByRole("checkbox", { name: "Review" }));
			fireEvent.click(screen.getByRole("checkbox", { name: "Draft" }));
			await act(async () => {});
			// The second toggle waits for the first instead of racing it.
			expect(apiMocks.updateChecklistItem).toHaveBeenCalledTimes(1);
			await act(async () => {
				resolveFirst({ ...item(2, "Review", true), cardVersion: 4 });
			});
			expect(apiMocks.updateChecklistItem).toHaveBeenCalledTimes(2);
			expect(apiMocks.updateChecklistItem).toHaveBeenLastCalledWith(
				7,
				41,
				1,
				{ done: false },
				4,
			);
		});

		it("sends the version the list was loaded at, past this client's own writes", async () => {
			apiMocks.listChecklistItems.mockResolvedValue({
				items: ITEMS,
				cardVersion: 6,
			});
			apiMocks.updateChecklistItem.mockResolvedValue({
				...item(2, "Review", true),
				cardVersion: 8,
			});
			// A chip edit went 6 → 7 before the board refreshed.
			noteCardWrite(41, 6, 7);
			renderChip();
			fireEvent.click(screen.getByRole("button", { name: /Checklist/ }));
			await flush();
			await act(async () => {
				fireEvent.click(screen.getByRole("checkbox", { name: "Review" }));
			});
			expect(apiMocks.updateChecklistItem).toHaveBeenLastCalledWith(
				7,
				41,
				2,
				{ done: true },
				7,
			);
			// The reply is shared, so a chip edit next sends version 8.
			expect(newestCardVersion(41, 6)).toBe(8);
		});

		it("does not adopt a teammate's newer version; it reloads the list", async () => {
			apiMocks.listChecklistItems.mockResolvedValue({
				items: ITEMS,
				cardVersion: 3,
			});
			const { rerender } = renderChip();
			fireEvent.click(screen.getByRole("button", { name: /Checklist/ }));
			await flush();
			expect(apiMocks.listChecklistItems).toHaveBeenCalledTimes(1);
			// Same counts, newer version someone else made.
			apiMocks.listChecklistItems.mockResolvedValue({
				items: [item(1, "Draft", false), item(2, "Review", true)],
				cardVersion: 4,
			});
			rerender(
				<div>
					<CardChecklistChip
						cardId={41}
						cardVersion={4}
						checklist={{ done: 1, total: 2 }}
						editable
					/>
				</div>,
			);
			await flush();
			expect(apiMocks.listChecklistItems).toHaveBeenCalledTimes(2);
			expect(
				(screen.getByRole("checkbox", { name: "Review" }) as HTMLInputElement)
					.checked,
			).toBe(true);
			apiMocks.updateChecklistItem.mockResolvedValue({
				...item(2, "Review", false),
				cardVersion: 5,
			});
			await act(async () => {
				fireEvent.click(screen.getByRole("checkbox", { name: "Review" }));
			});
			expect(apiMocks.updateChecklistItem).toHaveBeenLastCalledWith(
				7,
				41,
				2,
				{ done: false },
				4,
			);
		});

		it("reloads when a teammate's change landed during the first load", async () => {
			let resolveFirst: (v: unknown) => void = () => {};
			apiMocks.listChecklistItems.mockImplementationOnce(
				() => new Promise((resolve) => (resolveFirst = resolve)),
			);
			const { rerender } = renderChip();
			fireEvent.click(screen.getByRole("button", { name: /Checklist/ }));
			rerender(
				<div>
					<CardChecklistChip
						cardId={41}
						cardVersion={4}
						checklist={{ done: 1, total: 2 }}
						editable
					/>
				</div>,
			);
			apiMocks.listChecklistItems.mockResolvedValue({
				items: ITEMS,
				cardVersion: 4,
			});
			await act(async () => {
				resolveFirst({ items: ITEMS, cardVersion: 3 });
			});
			await flush();
			expect(apiMocks.listChecklistItems).toHaveBeenCalledTimes(2);
		});

		it("reverts, explains and reloads on a version conflict", async () => {
			const { ApiError } = await import("../../shared/apiRequest");
			apiMocks.updateChecklistItem.mockRejectedValue(
				new ApiError(
					"Someone else updated this card first.",
					409,
					"version_conflict",
				),
			);
			renderChip();
			fireEvent.click(screen.getByRole("button", { name: /Checklist/ }));
			await flush();
			expect(apiMocks.listChecklistItems).toHaveBeenCalledTimes(1);
			await act(async () => {
				fireEvent.click(screen.getByRole("checkbox", { name: "Review" }));
			});
			await flush();
			expect(
				(screen.getByRole("checkbox", { name: "Review" }) as HTMLInputElement)
					.checked,
			).toBe(false);
			expect(screen.getByRole("alert").textContent).toBe(
				"Someone else changed this card. Showing the latest.",
			);
			expect(apiMocks.listChecklistItems).toHaveBeenCalledTimes(2);
		});

		it("drops a toggle queued behind a conflict", async () => {
			const { ApiError } = await import("../../shared/apiRequest");
			let rejectFirst: (e: unknown) => void = () => {};
			apiMocks.updateChecklistItem.mockImplementationOnce(
				() => new Promise((_r, reject) => (rejectFirst = reject)),
			);
			renderChip();
			fireEvent.click(screen.getByRole("button", { name: /Checklist/ }));
			await flush();
			fireEvent.click(screen.getByRole("checkbox", { name: "Review" }));
			fireEvent.click(screen.getByRole("checkbox", { name: "Draft" }));
			await act(async () => {});
			await act(async () => {
				rejectFirst(new ApiError("stale", 409, "version_conflict"));
			});
			await flush();
			expect(apiMocks.updateChecklistItem).toHaveBeenCalledTimes(1);
			expect(
				(screen.getByRole("checkbox", { name: "Draft" }) as HTMLInputElement)
					.checked,
			).toBe(true);
		});
	});
});
