import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import type { CardAssignee } from "./boardTypes";
import { CardAssigneeChip } from "./CardAssigneeChip";

const catalogState = vi.hoisted(() => ({
	current: null as unknown as TaskMetadataCatalogs,
}));

vi.mock("../../shared/TaskMetadataCatalogProvider", () => ({
	useTaskMetadataCatalogs: () => catalogState.current,
}));

const MEMBERS = [
	{ userId: 1, username: "ana", displayName: "Ana", role: "member" },
	{ userId: 2, username: "budi", displayName: "Budi", role: "member" },
	{ userId: 3, username: "citra", displayName: "Citra", role: "member" },
] as const;

const ANA: CardAssignee = { id: 1, username: "ana", displayName: "Ana" };
const LEGACY: CardAssignee = {
	id: 9,
	username: "old",
	displayName: "Old Member",
};

function setCatalog(assignee: TaskMetadataCatalogs["assignee"]) {
	catalogState.current = {
		assignee,
		priority: { status: "loading" },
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
	assignees: CardAssignee[] = [],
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
			<CardAssigneeChip assignees={assignees} onChange={onChange} />
		</div>,
	);
	return { onChange };
}

function openChip(name: string | RegExp) {
	const chip = screen.getByRole("button", { name });
	fireEvent.click(chip);
	return chip;
}

function option(name: RegExp) {
	return screen.getByRole("option", { name });
}

describe("CardAssigneeChip", () => {
	beforeEach(() => {
		setCatalog({ status: "ready", items: [...MEMBERS] });
	});
	afterEach(() => cleanup());

	describe("static", () => {
		it("shows a muted Unassigned chip when nobody is assigned", () => {
			render(<CardAssigneeChip assignees={[]} />);
			expect(screen.getByText("Unassigned")).toBeTruthy();
			expect(screen.queryByRole("button")).toBeNull();
		});

		it("shows the avatar stack", () => {
			render(<CardAssigneeChip assignees={[ANA, LEGACY]} />);
			expect(screen.getAllByLabelText(/^Assigned to /)).toHaveLength(2);
			expect(screen.queryByRole("button")).toBeNull();
		});
	});

	it("names the interactive chip by its assignees", () => {
		renderChip([ANA, LEGACY]);
		expect(
			screen.getByRole("button", { name: "Assignees: Ana, Old Member" }),
		).toBeTruthy();
		cleanup();
		renderChip();
		const empty = screen.getByRole("button", { name: "Assignees: none" });
		expect(empty.textContent).toContain("Unassigned");
	});

	it("opens without reaching the card's handlers", () => {
		const parent = {
			onClick: vi.fn(),
			onKeyDown: vi.fn(),
			onPointerDown: vi.fn(),
		};
		renderChip([], parent);
		const chip = screen.getByRole("button", { name: "Assignees: none" });
		fireEvent.pointerDown(chip);
		fireEvent.keyDown(chip, { key: " " });
		fireEvent.click(chip);
		expect(screen.getByRole("dialog", { name: "Assignees" })).toBeTruthy();
		fireEvent.click(option(/Budi/));
		expect(parent.onClick).not.toHaveBeenCalled();
		expect(parent.onKeyDown).not.toHaveBeenCalled();
		expect(parent.onPointerDown).not.toHaveBeenCalled();
	});

	it("focuses the member search when it opens", async () => {
		renderChip();
		openChip("Assignees: none");
		await flushFrames();
		expect(document.activeElement).toBe(
			screen.getByRole("combobox", { name: "Search members" }),
		);
	});

	it("saves the edited set once when closed", async () => {
		const { onChange } = renderChip([ANA]);
		openChip("Assignees: Ana");
		expect(option(/Ana/).getAttribute("aria-selected")).toBe("true");
		fireEvent.click(option(/Budi/));
		fireEvent.click(option(/Ana/));
		expect(onChange).not.toHaveBeenCalled();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Close assignees" }));
		});
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenCalledWith([2]);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("saves the set on Cmd+Enter", async () => {
		const { onChange } = renderChip();
		openChip("Assignees: none");
		fireEvent.click(option(/Budi/));
		await act(async () => {
			fireEvent.keyDown(screen.getByRole("dialog", { name: "Assignees" }), {
				key: "Enter",
				metaKey: true,
			});
		});
		expect(onChange).toHaveBeenCalledWith([2]);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("has no Done button", () => {
		renderChip();
		openChip("Assignees: none");
		expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
	});

	it("does not save an unchanged set", async () => {
		const { onChange } = renderChip([ANA]);
		openChip("Assignees: Ana");
		fireEvent.click(option(/Budi/));
		fireEvent.click(option(/Budi/));
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Close assignees" }));
		});
		expect(onChange).not.toHaveBeenCalled();
	});

	it("discards the draft on Escape and returns focus to the chip", async () => {
		const { onChange } = renderChip();
		const chip = openChip("Assignees: none");
		fireEvent.click(option(/Budi/));
		fireEvent.keyDown(document, { key: "Escape" });
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(onChange).not.toHaveBeenCalled();
		await flushFrames();
		expect(document.activeElement).toBe(chip);
	});

	it("saves a changed set on an outside press without stealing focus", async () => {
		const { onChange } = renderChip();
		const chip = openChip("Assignees: none");
		fireEvent.click(option(/Citra/));
		await act(async () => {
			fireEvent.mouseDown(document.body);
		});
		expect(onChange).toHaveBeenCalledWith([3]);
		await flushFrames();
		expect(document.activeElement).not.toBe(chip);
	});

	it("toggles the active member with the keyboard", async () => {
		const { onChange } = renderChip();
		openChip("Assignees: none");
		const search = screen.getByRole("combobox", { name: "Search members" });
		fireEvent.keyDown(search, { key: "ArrowDown" });
		fireEvent.keyDown(search, { key: "Enter" });
		expect(option(/Budi/).getAttribute("aria-selected")).toBe("true");
		expect(screen.getByRole("dialog", { name: "Assignees" })).toBeTruthy();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Close assignees" }));
		});
		expect(onChange).toHaveBeenCalledWith([2]);
	});

	it("keeps a current assignee the catalog no longer lists", () => {
		renderChip([LEGACY]);
		openChip("Assignees: Old Member");
		expect(option(/Old Member/).getAttribute("aria-selected")).toBe("true");
	});

	it("shows loading, failed and empty catalog states", () => {
		setCatalog({ status: "loading" });
		renderChip();
		openChip("Assignees: none");
		expect(screen.getByText("Loading members…")).toBeTruthy();
		cleanup();

		setCatalog({ status: "failed", error: "boom" });
		renderChip();
		openChip("Assignees: none");
		expect(screen.getByText("Couldn't load members.")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(catalogState.current.retry).toHaveBeenCalledWith("assignee");
		cleanup();

		setCatalog({ status: "empty" });
		renderChip();
		openChip("Assignees: none");
		expect(screen.getByText("No members in this workspace yet.")).toBeTruthy();
	});

	it("ignores clicks while a save is in flight", async () => {
		let resolveSave: (value: string) => void = () => {};
		const onChange = vi.fn(
			() =>
				new Promise<string>((resolve) => {
					resolveSave = resolve;
				}),
		);
		render(<CardAssigneeChip assignees={[]} onChange={onChange} />);
		const chip = openChip("Assignees: none");
		fireEvent.click(option(/Budi/));
		fireEvent.click(screen.getByRole("button", { name: "Close assignees" }));
		expect(chip.getAttribute("aria-disabled")).toBe("true");
		fireEvent.click(chip);
		expect(screen.queryByRole("dialog")).toBeNull();
		await act(async () => {
			resolveSave("saved");
		});
		expect(chip.hasAttribute("aria-disabled")).toBe(false);
	});
});
