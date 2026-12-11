import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CardDueDateChip } from "./CardDueDateChip";

async function flushFrames() {
	await act(async () => {
		await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
	});
}

function renderChip(
	props: Partial<Parameters<typeof CardDueDateChip>[0]> = {},
	parent: {
		onClick?: () => void;
		onKeyDown?: () => void;
		onPointerDown?: () => void;
	} = {},
) {
	const onChange = vi.fn().mockResolvedValue("saved");
	render(
		<div
			data-testid="card"
			onClick={parent.onClick}
			onKeyDown={parent.onKeyDown}
			onPointerDown={parent.onPointerDown}
		>
			<CardDueDateChip
				dueDate={null}
				overdue={false}
				onChange={onChange}
				{...props}
			/>
		</div>,
	);
	return { onChange };
}

function dateInput() {
	return screen.getByLabelText("Due date value") as HTMLInputElement;
}

describe("CardDueDateChip", () => {
	afterEach(() => cleanup());

	it("renders a static 'No due date' span without a handler", () => {
		render(<CardDueDateChip dueDate={null} overdue={false} />);
		expect(screen.getByText("No due date")).toBeTruthy();
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("renders a static formatted date with its due-date title", () => {
		render(<CardDueDateChip dueDate="2026-09-05" overdue />);
		expect(screen.getByTitle("Overdue").textContent).toContain("Sep 5");
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("renders an interactive empty chip with an accessible name", () => {
		renderChip();
		expect(
			screen.getByRole("button", { name: "Due date: not set" }).textContent,
		).toContain("No due date");
	});

	it("names a set, overdue date", () => {
		renderChip({ dueDate: "2026-09-05", overdue: true });
		expect(
			screen.getByRole("button", { name: "Due date: Sep 5, overdue" }),
		).toBeTruthy();
	});

	it("opens the picker without reaching the card's handlers", () => {
		const parent = {
			onClick: vi.fn(),
			onKeyDown: vi.fn(),
			onPointerDown: vi.fn(),
		};
		renderChip({}, parent);
		const chip = screen.getByRole("button", { name: "Due date: not set" });
		fireEvent.pointerDown(chip);
		fireEvent.keyDown(chip, { key: " " });
		fireEvent.click(chip);
		expect(screen.getByRole("dialog", { name: "Due date" })).toBeTruthy();
		fireEvent.click(dateInput());
		expect(parent.onClick).not.toHaveBeenCalled();
		expect(parent.onKeyDown).not.toHaveBeenCalled();
		expect(parent.onPointerDown).not.toHaveBeenCalled();
	});

	it("saves once when closed after several partial changes", async () => {
		const { onChange } = renderChip();
		fireEvent.click(screen.getByRole("button", { name: "Due date: not set" }));
		for (const value of [
			"0002-12-20",
			"0020-12-20",
			"0202-12-20",
			"2026-12-20",
		]) {
			fireEvent.change(dateInput(), { target: { value } });
		}
		expect(onChange).not.toHaveBeenCalled();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Close due date" }));
		});
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenCalledWith("2026-12-20");
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("saves on plain Enter in the date input", async () => {
		const { onChange } = renderChip();
		fireEvent.click(screen.getByRole("button", { name: "Due date: not set" }));
		fireEvent.change(dateInput(), { target: { value: "2026-12-21" } });
		await act(async () => {
			fireEvent.keyDown(dateInput(), { key: "Enter" });
		});
		expect(onChange).toHaveBeenCalledWith("2026-12-21");
	});

	it("saves once on Cmd+Enter in the date input", async () => {
		const { onChange } = renderChip();
		fireEvent.click(screen.getByRole("button", { name: "Due date: not set" }));
		fireEvent.change(dateInput(), { target: { value: "2026-12-21" } });
		await act(async () => {
			fireEvent.keyDown(dateInput(), { key: "Enter", metaKey: true });
		});
		expect(onChange).toHaveBeenCalledTimes(1);
	});

	it("does not save an implausible year", async () => {
		const { onChange } = renderChip();
		fireEvent.click(screen.getByRole("button", { name: "Due date: not set" }));
		fireEvent.change(dateInput(), { target: { value: "0202-12-20" } });
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Close due date" }));
		});
		expect(onChange).not.toHaveBeenCalled();
	});

	it("cancels on Escape and returns focus to the chip", async () => {
		const { onChange } = renderChip();
		const chip = screen.getByRole("button", { name: "Due date: not set" });
		fireEvent.click(chip);
		fireEvent.change(dateInput(), { target: { value: "2026-12-20" } });
		fireEvent.keyDown(document, { key: "Escape" });
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(onChange).not.toHaveBeenCalled();
		await flushFrames();
		expect(document.activeElement).toBe(chip);
	});

	it("does not save an unchanged date", async () => {
		const { onChange } = renderChip({ dueDate: "2026-12-20" });
		fireEvent.click(screen.getByRole("button", { name: /^Due date: Dec 20/ }));
		expect(dateInput().value).toBe("2026-12-20");
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Close due date" }));
		});
		expect(onChange).not.toHaveBeenCalled();
	});

	it("clears a set date and hides Clear when nothing is set", async () => {
		const { onChange } = renderChip({ dueDate: "2026-12-20" });
		fireEvent.click(screen.getByRole("button", { name: /^Due date: Dec 20/ }));
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Clear due date" }));
		});
		expect(onChange).toHaveBeenCalledWith(null);
		cleanup();
		renderChip();
		fireEvent.click(screen.getByRole("button", { name: "Due date: not set" }));
		expect(screen.queryByRole("button", { name: "Clear due date" })).toBeNull();
	});

	it("keeps the draft when the open chip is pressed again", () => {
		renderChip();
		const chip = screen.getByRole("button", { name: "Due date: not set" });
		fireEvent.click(chip);
		fireEvent.change(dateInput(), { target: { value: "2026-12-20" } });
		fireEvent.mouseDown(chip);
		fireEvent.click(chip);
		expect(screen.getByRole("dialog", { name: "Due date" })).toBeTruthy();
		expect(dateInput().value).toBe("2026-12-20");
	});

	it("ignores clicks while a save is in flight", async () => {
		let resolveSave: (value: string) => void = () => {};
		const onChange = vi.fn(
			() =>
				new Promise<string>((resolve) => {
					resolveSave = resolve;
				}),
		);
		renderChip({ onChange });
		const chip = screen.getByRole("button", { name: "Due date: not set" });
		fireEvent.click(chip);
		fireEvent.change(dateInput(), { target: { value: "2026-12-20" } });
		fireEvent.click(screen.getByRole("button", { name: "Close due date" }));
		expect(chip.getAttribute("aria-disabled")).toBe("true");
		fireEvent.click(chip);
		expect(screen.queryByRole("dialog")).toBeNull();
		await act(async () => {
			resolveSave("saved");
		});
		expect(chip.hasAttribute("aria-disabled")).toBe(false);
	});

	describe("outside presses", () => {
		function renderTwoChips() {
			const onChangeA = vi.fn().mockResolvedValue("saved");
			const onChangeB = vi.fn().mockResolvedValue("saved");
			render(
				<div>
					<CardDueDateChip
						dueDate={null}
						overdue={false}
						onChange={onChangeA}
					/>
					<CardDueDateChip
						dueDate="2026-12-20"
						overdue={false}
						onChange={onChangeB}
					/>
				</div>,
			);
			return {
				onChangeA,
				onChangeB,
				chipA: screen.getByRole("button", { name: "Due date: not set" }),
				chipB: screen.getByRole("button", { name: /^Due date: Dec 20/ }),
			};
		}

		it("pressing another chip saves the first draft and leaves one dialog", async () => {
			const { onChangeA, onChangeB, chipA, chipB } = renderTwoChips();
			fireEvent.click(chipA);
			fireEvent.change(dateInput(), { target: { value: "2026-12-24" } });
			await act(async () => {
				fireEvent.mouseDown(chipB);
				fireEvent.click(chipB);
			});
			expect(screen.getAllByRole("dialog")).toHaveLength(1);
			expect(onChangeA).toHaveBeenCalledTimes(1);
			expect(onChangeA).toHaveBeenCalledWith("2026-12-24");
			expect(onChangeB).not.toHaveBeenCalled();
			expect(dateInput().value).toBe("2026-12-20");
			await flushFrames();
			expect(document.activeElement).not.toBe(chipA);
			expect(document.activeElement).toBe(dateInput());
		});

		it("saves a valid changed draft without stealing focus", async () => {
			const { onChange } = renderChip();
			const chip = screen.getByRole("button", { name: "Due date: not set" });
			fireEvent.click(chip);
			fireEvent.change(dateInput(), { target: { value: "2026-12-24" } });
			await act(async () => {
				fireEvent.mouseDown(document.body);
			});
			expect(screen.queryByRole("dialog")).toBeNull();
			expect(onChange).toHaveBeenCalledTimes(1);
			expect(onChange).toHaveBeenCalledWith("2026-12-24");
			await flushFrames();
			expect(document.activeElement).not.toBe(chip);
		});

		it.each([
			["an implausible", "0202-12-24"],
			["an empty", ""],
			["an unchanged", "2026-12-20"],
		])("closes without saving %s draft", async (_kind, value) => {
			const { onChange } = renderChip({ dueDate: "2026-12-20" });
			fireEvent.click(
				screen.getByRole("button", { name: /^Due date: Dec 20/ }),
			);
			fireEvent.change(dateInput(), { target: { value } });
			await act(async () => {
				fireEvent.mouseDown(document.body);
			});
			expect(screen.queryByRole("dialog")).toBeNull();
			expect(onChange).not.toHaveBeenCalled();
		});
	});

	it("explains an implausible date and stays open when closed", async () => {
		const { onChange } = renderChip();
		fireEvent.click(screen.getByRole("button", { name: "Due date: not set" }));
		fireEvent.change(dateInput(), { target: { value: "0202-12-20" } });
		const message = screen.getByRole("status");
		expect(message.textContent).toBe("Enter a valid date (YYYY-MM-DD)");
		expect(dateInput().getAttribute("aria-describedby")).toBe(message.id);
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Close due date" }));
		});
		expect(screen.getByRole("dialog", { name: "Due date" })).toBeTruthy();
		expect(onChange).not.toHaveBeenCalled();
		fireEvent.change(dateInput(), { target: { value: "2026-12-20" } });
		expect(screen.queryByRole("status")).toBeNull();
	});

	describe("inline calendar", () => {
		it("saves a clicked day once and closes", async () => {
			const { onChange } = renderChip({ dueDate: "2026-12-13" });
			fireEvent.click(
				screen.getByRole("button", { name: /^Due date: Dec 13/ }),
			);
			fireEvent.change(dateInput(), { target: { value: "2026-1" } });
			await act(async () => {
				fireEvent.click(
					screen.getByRole("button", { name: "Friday, December 18, 2026" }),
				);
			});
			expect(onChange).toHaveBeenCalledTimes(1);
			expect(onChange).toHaveBeenCalledWith("2026-12-18");
			expect(screen.queryByRole("dialog")).toBeNull();
		});

		it("closes without saving when the saved day is clicked", async () => {
			const { onChange } = renderChip({ dueDate: "2026-12-13" });
			fireEvent.click(
				screen.getByRole("button", { name: /^Due date: Dec 13/ }),
			);
			await act(async () => {
				fireEvent.click(
					screen.getByRole("button", { name: "Sunday, December 13, 2026" }),
				);
			});
			expect(onChange).not.toHaveBeenCalled();
			expect(screen.queryByRole("dialog")).toBeNull();
		});

		it("highlights a valid typed draft", () => {
			renderChip({ dueDate: "2026-12-13" });
			fireEvent.click(
				screen.getByRole("button", { name: /^Due date: Dec 13/ }),
			);
			fireEvent.change(dateInput(), { target: { value: "2026-12-20" } });
			expect(
				screen
					.getByRole("button", { name: "Sunday, December 20, 2026" })
					.getAttribute("aria-pressed"),
			).toBe("true");
		});
	});

	describe("typed validation", () => {
		it.each([
			"2026-02-31",
			"2026-13-01",
		])("rejects the impossible date %s", async (value) => {
			const { onChange } = renderChip();
			fireEvent.click(
				screen.getByRole("button", { name: "Due date: not set" }),
			);
			fireEvent.change(dateInput(), { target: { value } });
			expect(screen.getByRole("status").textContent).toBe(
				"Enter a valid date (YYYY-MM-DD)",
			);
			await act(async () => {
				fireEvent.click(screen.getByRole("button", { name: "Close due date" }));
			});
			expect(onChange).not.toHaveBeenCalled();
			expect(screen.getByRole("dialog", { name: "Due date" })).toBeTruthy();
		});

		it("stays quiet while a date is half typed", () => {
			renderChip();
			fireEvent.click(
				screen.getByRole("button", { name: "Due date: not set" }),
			);
			fireEvent.change(dateInput(), { target: { value: "2026-1" } });
			expect(screen.queryByRole("status")).toBeNull();
			expect(dateInput().hasAttribute("aria-invalid")).toBe(false);
		});

		it("explains a half-typed date after a close attempt and resets on edit", async () => {
			const { onChange } = renderChip();
			fireEvent.click(
				screen.getByRole("button", { name: "Due date: not set" }),
			);
			fireEvent.change(dateInput(), { target: { value: "2026-1" } });
			await act(async () => {
				fireEvent.click(screen.getByRole("button", { name: "Close due date" }));
			});
			expect(onChange).not.toHaveBeenCalled();
			expect(screen.getByRole("status").textContent).toBe(
				"Enter a valid date (YYYY-MM-DD)",
			);
			fireEvent.change(dateInput(), { target: { value: "2026-12" } });
			expect(screen.queryByRole("status")).toBeNull();
		});
	});
});
