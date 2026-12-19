// @vitest-environment jsdom
// client/src/components/ColumnView.test.tsx — jsdom; no jest-dom (see TemplatePicker.test.tsx)
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { attachDropNode, recordSortableItems } = vi.hoisted(() => ({
	attachDropNode: vi.fn(),
	recordSortableItems: vi.fn(),
}));

vi.mock("@dnd-kit/core", () => ({
	useDroppable: ({ id }: { id: string }) => ({
		setNodeRef: (node: HTMLElement | null) => attachDropNode(id, node),
		isOver: false,
	}),
}));
vi.mock("@dnd-kit/sortable", () => ({
	SortableContext: ({
		children,
		items,
	}: {
		children: React.ReactNode;
		items?: string[];
	}) => {
		recordSortableItems(items);
		return children;
	},
	verticalListSortingStrategy: {},
}));
vi.mock("./BoardContext", () => ({
	useBoard: () => ({}),
}));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: null }),
}));
const {
	mockGetWorkspaceMembers,
	mockListTrackerVocabularies,
	mockListTrackerProjects,
} = vi.hoisted(() => ({
	mockGetWorkspaceMembers: vi.fn(),
	mockListTrackerVocabularies: vi.fn(),
	mockListTrackerProjects: vi.fn(),
}));

vi.mock("../../api", () => ({
	api: {
		getWorkspaceMembers: (...args: unknown[]) =>
			mockGetWorkspaceMembers(...args),
		listTrackerVocabularies: (...args: unknown[]) =>
			mockListTrackerVocabularies(...args),
		listTrackerProjects: (...args: unknown[]) =>
			mockListTrackerProjects(...args),
	},
}));
vi.mock("./CardView", async () => {
	const { createElement } = await import("react");
	return {
		default: ({ card }: { card: { title: string } }) =>
			createElement("p", null, card.title),
	};
});

const SWATCHES = [
	"oklch(88% 0.09 47.3)",
	"oklch(90% 0.08 120)",
	"oklch(89% 0.07 200)",
	"oklch(87% 0.09 280)",
	"oklch(91% 0.06 40)",
];

vi.mock("./columnColorUtils", async (importOriginal) => {
	const actual = await importOriginal<typeof import("./columnColorUtils")>();
	return {
		...actual,
		generateSwatchCandidates: vi.fn(() => [...SWATCHES]),
	};
});

import { TaskMetadataCatalogProvider } from "../../shared/TaskMetadataCatalogProvider";
import type {
	Card,
	Column,
	TrackerProject,
	TrackerVocabulary,
	WorkspaceMember,
} from "../../types";
import ColumnView from "./ColumnView";
import { generateSwatchCandidates } from "./columnColorUtils";

const members: WorkspaceMember[] = [
	{ userId: 1, username: "rafi", displayName: "Rafi", role: "member" },
];
const priorities: TrackerVocabulary[] = [
	{ id: 10, kind: "priority", name: "High", position: 1, colour: "#f00" },
];
const labels: TrackerVocabulary[] = [
	{ id: 20, kind: "label", name: "Bug", position: 1, colour: "#00f" },
];
const projects: TrackerProject[] = [
	{
		id: 1,
		name: "Web",
		startDate: null,
		endDate: null,
		position: 1,
		version: 1,
		phases: [],
	},
];

function mockReadyCatalogs() {
	mockGetWorkspaceMembers.mockResolvedValue({ members });
	mockListTrackerVocabularies.mockImplementation(
		(_workspaceId: number, kind: string) => {
			if (kind === "priority") return Promise.resolve(priorities);
			if (kind === "label") return Promise.resolve(labels);
			return Promise.resolve([]);
		},
	);
	mockListTrackerProjects.mockResolvedValue(projects);
}

function findOverflowHiddenAncestor(element: Element): Element | null {
	let node: Element | null = element.parentElement;
	while (node) {
		if (node.classList.contains("overflow-hidden")) return node;
		node = node.parentElement;
	}
	return null;
}

function renderColumns(
	columns: Column[],
	onUpdateColumn = vi.fn().mockResolvedValue(undefined),
	cardFilter?: (card: Card) => boolean,
) {
	const onOpenCard = vi.fn();
	const onAddCard = vi.fn().mockResolvedValue(undefined);
	const onDeleteColumn = vi.fn().mockResolvedValue(undefined);
	const buildView = (current: Column[]) => (
		<TaskMetadataCatalogProvider workspaceId={7}>
			{current.map((column) => (
				<ColumnView
					key={column.id}
					column={column}
					onOpenCard={onOpenCard}
					onAddCard={onAddCard}
					onUpdateColumn={onUpdateColumn}
					onDeleteColumn={onDeleteColumn}
					cardFilter={cardFilter}
				/>
			))}
		</TaskMetadataCatalogProvider>
	);
	const view = render(buildView(columns));
	return {
		rerenderColumns(current: Column[]) {
			view.rerender(buildView(current));
		},
		onUpdateColumn,
	};
}

function renderColumn(column = makeColumn()) {
	return renderColumns([column]);
}

function makeColumn(overrides: Partial<Column> = {}): Column {
	return {
		id: 1,
		title: "Todo",
		position: 0,
		wipLimit: null,
		policy: "",
		isDone: false,
		statusRole: "backlog" as const,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards: [],
		...overrides,
	};
}

function makeCard(id: number): Card {
	return {
		id,
		columnId: 1,
		title: `Task ${id}`,
		description: "",
		position: id,
		version: 1,
		createdAt: "2026-12-07T00:00:00Z",
		updatedAt: "2026-12-07T00:00:00Z",
		startedAt: null,
		doneAt: null,
		dueDate: null,
		assignees: [],
	};
}

function openSettings(
	column: Column,
	onUpdate = vi.fn().mockResolvedValue(undefined),
) {
	renderColumns([column], onUpdate);
	fireEvent.click(screen.getByRole("button", { name: /edit todo column/i }));
	return { onUpdate };
}

afterEach(cleanup);

beforeEach(() => {
	attachDropNode.mockClear();
	recordSortableItems.mockClear();
	mockReadyCatalogs();
});

describe("Kanban column appearance", () => {
	it("Scan populated and empty columns", () => {
		renderColumns([
			makeColumn({ title: "Backlog", cards: [makeCard(1), makeCard(2)] }),
			makeColumn({ id: 2, title: "Shipped", isDone: true }),
		]);

		const backlog = screen
			.getByRole("heading", { name: "Backlog" })
			.closest("section")!;
		const shipped = screen
			.getByRole("heading", { name: "Shipped" })
			.closest("section")!;
		expect(within(backlog).getByRole("img", { name: "Open" })).toBeTruthy();
		expect(within(shipped).getByRole("img", { name: "Done" })).toBeTruthy();
		expect(within(backlog).getByText("2").classList.contains("bg-white")).toBe(
			true,
		);
		expect(within(shipped).getByText("0")).toBeTruthy();

		const emptyState = within(shipped).getByText("Nothing here yet.");
		expect(attachDropNode).toHaveBeenCalledWith(
			"col-2",
			emptyState.parentElement,
		);
	});

	it("Respect configured colors", async () => {
		vi.mocked(generateSwatchCandidates)
			.mockReturnValueOnce(["powder-blue", ...SWATCHES.slice(1)])
			.mockReturnValueOnce([...SWATCHES]);
		const legacy = makeColumn({ id: 3, title: "Legacy", color: "powder-blue" });
		const custom = makeColumn({ id: 2, title: "Custom", color: SWATCHES[0] });
		const { onUpdateColumn, rerenderColumns } = renderColumns([legacy, custom]);
		const legacyColumn = screen
			.getByRole("heading", { name: "Legacy" })
			.closest("section")!;
		const customColumn = screen
			.getByRole("heading", { name: "Custom" })
			.closest("section")!;

		expect(legacyColumn.classList.contains("bg-cat-lavender-100")).toBe(true);
		expect(customColumn.style.borderColor).toMatch(/^oklch\(/);
		expect(customColumn.style.backgroundColor).toMatch(/^oklch\(/);

		for (const [element, column] of [
			[legacyColumn, legacy],
			[customColumn, custom],
		] as const) {
			fireEvent.click(
				within(element).getByRole("button", {
					name: `Edit ${column.title} column`,
				}),
			);
			expect(
				within(element)
					.getByRole("button", { name: "Color swatch 1" })
					.getAttribute("aria-pressed"),
			).toBe("true");
		}

		fireEvent.click(
			within(legacyColumn).getByRole("button", { name: "Remove color" }),
		);
		fireEvent.click(within(legacyColumn).getByRole("button", { name: "Save" }));
		expect(onUpdateColumn).toHaveBeenCalledWith(
			legacy.id,
			expect.objectContaining({ color: null }),
		);
		await within(legacyColumn).findByRole("button", {
			name: "Edit Legacy column",
			expanded: false,
		});

		rerenderColumns([{ ...legacy, color: null }, custom]);
		expect(legacyColumn.classList.contains("bg-cat-butter-100")).toBe(true);
		expect(customColumn.style.backgroundColor).toMatch(/^oklch\(/);
	});

	it("Surface at-limit and over-limit states", () => {
		const cards = [makeCard(1), makeCard(2), makeCard(3)];
		const column = makeColumn({ wipLimit: 2, color: SWATCHES[0] });
		const columnAtCount = (count: number) => ({
			...column,
			cards: cards.slice(0, count),
		});
		const { rerenderColumns } = renderColumn(columnAtCount(1));
		const section = screen
			.getByRole("heading", { name: "Todo" })
			.closest("section")!;
		const addButton = screen.getByRole<HTMLButtonElement>("button", {
			name: "Add card",
		});
		const savedBackground = section.style.backgroundColor;
		expect(savedBackground).toMatch(/^oklch\(/);
		expect(addButton.disabled).toBe(false);

		rerenderColumns([columnAtCount(2)]);
		expect(screen.getByText("2 / 2").getAttribute("title")).toBe(
			"WIP limit reached",
		);
		expect(addButton.disabled).toBe(true);

		rerenderColumns([columnAtCount(3)]);
		expect(screen.getByText("3 / 2").getAttribute("title")).toBe(
			"WIP limit exceeded",
		);
		expect(addButton.disabled).toBe(true);
		expect(section.classList.contains("bg-error-100/40")).toBe(true);
		expect(section.style.backgroundColor).toBe("");
		fireEvent.click(screen.getByRole("button", { name: "Edit Todo column" }));
		expect(
			screen.getByRole("button", { name: "Color swatch 1", pressed: true }),
		).toBeTruthy();

		rerenderColumns([columnAtCount(1)]);
		expect(section.style.backgroundColor).toBe(savedBackground);
		expect(addButton.disabled).toBe(false);
	});
});

describe("Add card @ command popover", () => {
	it("renders the field menu outside the column overflow-hidden boundary", async () => {
		renderColumn();

		fireEvent.click(screen.getByRole("button", { name: /add card/i }));
		const textarea = await screen.findByRole("combobox", {
			name: "Task title",
		});
		fireEvent.change(textarea, { target: { value: "buat laporan " } });
		fireEvent.keyDown(textarea, { key: "@" });

		const listbox = await screen.findByRole("listbox", { name: "Task fields" });
		expect(findOverflowHiddenAncestor(listbox)).toBeNull();
		expect(screen.getByRole("option", { name: /Assignee/i })).toBeTruthy();
		expect(screen.getByRole("option", { name: /Priority/i })).toBeTruthy();
	});
});

describe("Kanban column header actions", () => {
	it("Use the header controls to open the editor or column settings", async () => {
		renderColumn(makeColumn({ policy: "Pull from the top." }));
		const header = screen
			.getByRole("heading", { name: "Todo" })
			.closest("header")!;
		const add = within(header).getByRole<HTMLButtonElement>("button", {
			name: "Add card",
		});
		expect(add.type).toBe("button");
		fireEvent.click(add);

		const editor = await screen.findByRole("combobox", { name: "Task title" });
		expect(
			screen.getAllByRole("combobox", { name: "Task title" }),
		).toHaveLength(1);
		expect(editor.closest("header")).toBeNull();
		expect(document.activeElement).toBe(editor);

		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(screen.queryByRole("combobox", { name: "Task title" })).toBeNull();
		expect(document.activeElement).toBe(
			within(header).getByRole("button", { name: "Add card" }),
		);

		const menu = within(header).getByRole<HTMLButtonElement>("button", {
			name: "Edit Todo column",
		});
		expect(menu.type).toBe("button");
		fireEvent.click(menu);
		expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
		expect(menu.getAttribute("aria-expanded")).toBe("true");
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(menu.getAttribute("aria-expanded")).toBe("false");
		expect(screen.getByText("Pull from the top.")).toBeTruthy();
	});

	it("Use the header controls to recover focus when Add card becomes disabled", async () => {
		const column = makeColumn({ wipLimit: 1 });
		const { rerenderColumns } = renderColumn(column);
		const header = screen
			.getByRole("heading", { name: "Todo" })
			.closest("header")!;
		fireEvent.click(within(header).getByRole("button", { name: "Add card" }));
		await screen.findByRole("combobox", { name: "Task title" });

		rerenderColumns([{ ...column, cards: [makeCard(1)] }]);
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(
			within(header).getByRole<HTMLButtonElement>("button", {
				name: "Add card",
			}).disabled,
		).toBe(true);
		expect(document.activeElement).toBe(
			within(header).getByRole("button", { name: "Edit Todo column" }),
		);
	});
});

describe("Done column stack", () => {
	function stackButton(name: string) {
		return screen.queryByRole("button", { name });
	}

	it("stacks a Done column and expands the mounted cards", () => {
		const column = makeColumn({
			title: "Done",
			isDone: true,
			statusRole: "in_progress" as const,
			cards: [makeCard(1), makeCard(2)],
		});
		const { rerenderColumns } = renderColumn(column);
		const section = screen
			.getByRole("heading", { name: "Done" })
			.closest("section")!;

		expect(within(section).getByText("Task 1")).toBeTruthy();
		expect(within(section).queryByText("Task 2")).toBeNull();
		expect(within(section).getByText("2")).toBeTruthy();
		expect(within(section).getAllByTestId("done-stack-edge")).toHaveLength(2);
		for (const edge of within(section).getAllByTestId("done-stack-edge")) {
			expect(edge.getAttribute("aria-hidden")).toBe("true");
		}
		expect(recordSortableItems.mock.calls.at(-1)?.[0]).toEqual(["card-1"]);

		fireEvent.click(
			within(section).getByRole("button", { name: "Show 1 more in Done" }),
		);
		expect(within(section).getByText("Task 2")).toBeTruthy();
		expect(recordSortableItems.mock.calls.at(-1)?.[0]).toEqual([
			"card-1",
			"card-2",
		]);
		expect(within(section).queryAllByTestId("done-stack-edge")).toHaveLength(0);

		fireEvent.click(
			within(section).getByRole("button", { name: "Stack Done" }),
		);
		expect(within(section).queryByText("Task 2")).toBeNull();
		expect(recordSortableItems.mock.calls.at(-1)?.[0]).toEqual(["card-1"]);

		fireEvent.click(
			within(section).getByRole("button", { name: "Show 1 more in Done" }),
		);
		rerenderColumns([{ ...column, cards: [makeCard(1)] }]);
		expect(stackButton("Stack Done")).toBeNull();
		expect(stackButton("Show 1 more in Done")).toBeNull();
		expect(within(section).getByText("Task 1")).toBeTruthy();
	});

	it("leaves short Done columns and open columns expanded", () => {
		renderColumns([
			makeColumn({
				title: "Done",
				isDone: true,
				statusRole: "in_progress" as const,
				cards: [makeCard(1)],
			}),
			makeColumn({
				id: 2,
				title: "Todo",
				cards: [makeCard(3), makeCard(4), makeCard(5)],
			}),
			makeColumn({ id: 3, title: "Empty", isDone: true, cards: [] }),
		]);

		expect(screen.getByText("Task 1")).toBeTruthy();
		expect(screen.getByText("Task 3")).toBeTruthy();
		expect(screen.getByText("Task 4")).toBeTruthy();
		expect(screen.getByText("Task 5")).toBeTruthy();
		expect(screen.getByText("Nothing here yet.")).toBeTruthy();
		expect(screen.queryByRole("button", { name: /Show \d+ more/ })).toBeNull();
		expect(screen.queryAllByTestId("done-stack-edge")).toHaveLength(0);
	});
});

describe("ColumnSettings color shuffle", () => {
	it("shows 5 swatches with none selected when column has no color", () => {
		openSettings(makeColumn({ color: null }));
		const swatches = screen.getAllByRole("button", {
			name: /^Color swatch \d$/i,
		});
		expect(swatches).toHaveLength(5);
		for (const btn of swatches) {
			expect(btn.getAttribute("aria-pressed")).toBe("false");
		}
	});

	it("calls generateSwatchCandidates with current selection on shuffle", () => {
		openSettings(makeColumn({ color: null }));
		fireEvent.click(screen.getByRole("button", { name: /^Color swatch 1$/i }));
		fireEvent.click(screen.getByRole("button", { name: /shuffle colors/i }));
		expect(generateSwatchCandidates).toHaveBeenLastCalledWith(SWATCHES[0]);
	});

	it("toggles selected swatch off to null", () => {
		openSettings(makeColumn({ color: null }));
		const first = screen.getByRole("button", { name: /^Color swatch 1$/i });
		fireEvent.click(first);
		fireEvent.click(first);
		for (const btn of screen.getAllByRole("button", {
			name: /^Color swatch \d$/i,
		})) {
			expect(btn.getAttribute("aria-pressed")).toBe("false");
		}
	});

	it("persists OKLCH only on Save", async () => {
		const { onUpdate } = openSettings(makeColumn({ color: null }));
		fireEvent.click(screen.getByRole("button", { name: /^Color swatch 1$/i }));
		fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
		expect(onUpdate).toHaveBeenCalledWith(
			1,
			expect.objectContaining({ color: SWATCHES[0] }),
		);
	});
});

describe("ColumnSettings isDone tip", () => {
	it("shows a copy-only tip when clearing a Done column", () => {
		const { onUpdate } = openSettings(makeColumn({ isDone: true }));
		fireEvent.change(screen.getByRole("combobox", { name: "Status" }), {
			target: { value: "in_progress" },
		});

		expect(
			screen.getByText(
				/Clearing the last Done column is allowed; saving remains available/i,
			),
		).toBeTruthy();
		expect(onUpdate).not.toHaveBeenCalled();
	});
});

describe("ColumnSettings saved color and clear", () => {
	const SAVED = "oklch(88% 0.09 47.3)";

	it("highlights saved OKLCH when settings reopen", () => {
		vi.mocked(generateSwatchCandidates).mockReturnValueOnce([
			SAVED,
			...SWATCHES.slice(1),
		]);
		openSettings(makeColumn({ color: SAVED }));
		const selected = screen.getByRole("button", { name: /^Color swatch 1$/i });
		expect(selected.getAttribute("aria-pressed")).toBe("true");
	});

	it("highlights saved legacy name when settings reopen", () => {
		vi.mocked(generateSwatchCandidates).mockReturnValueOnce([
			"powder-blue",
			...SWATCHES.slice(1),
		]);
		openSettings(makeColumn({ color: "powder-blue" }));
		const selected = screen.getByRole("button", { name: /^Color swatch 1$/i });
		expect(selected.getAttribute("aria-pressed")).toBe("true");
	});

	it("pins just-picked color (not original saved) on re-shuffle", () => {
		const PICKED = "oklch(90% 0.08 120)";
		openSettings(makeColumn({ color: SAVED }));
		fireEvent.click(screen.getByRole("button", { name: /^Color swatch 2$/i }));
		fireEvent.click(screen.getByRole("button", { name: /shuffle colors/i }));
		expect(generateSwatchCandidates).toHaveBeenLastCalledWith(PICKED);
	});

	it("clears color via X button then Save persists null", async () => {
		const { onUpdate } = openSettings(makeColumn({ color: SAVED }));
		fireEvent.click(screen.getByRole("button", { name: /remove color/i }));
		fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
		expect(onUpdate).toHaveBeenCalledWith(
			1,
			expect.objectContaining({ color: null }),
		);
	});
});

describe("Filtered column (#283)", () => {
	function renderFiltered(column: Column, cardFilter: (card: Card) => boolean) {
		render(
			<TaskMetadataCatalogProvider workspaceId={7}>
				<ColumnView
					column={column}
					cardFilter={cardFilter}
					onOpenCard={vi.fn()}
					onAddCard={vi.fn().mockResolvedValue(undefined)}
					onUpdateColumn={vi.fn().mockResolvedValue(undefined)}
					onDeleteColumn={vi.fn().mockResolvedValue(undefined)}
				/>
			</TaskMetadataCatalogProvider>,
		);
		return screen
			.getByRole("heading", { name: column.title })
			.closest("section")!;
	}

	it("shows only matching cards in order and keeps the full WIP count", () => {
		const section = renderFiltered(
			makeColumn({
				wipLimit: 3,
				cards: [makeCard(1), makeCard(2), makeCard(3)],
			}),
			(card) => card.id !== 2,
		);

		expect(within(section).getByText("Task 1")).toBeTruthy();
		expect(within(section).queryByText("Task 2")).toBeNull();
		expect(within(section).getByText("Task 3")).toBeTruthy();
		expect(recordSortableItems.mock.calls.at(-1)?.[0]).toEqual([
			"card-1",
			"card-3",
		]);
		expect(within(section).getByText("WIP limit reached:")).toBeTruthy();
		expect(section.textContent).toContain("3 / 3");
	});

	it("says no cards match when a column's cards are all filtered out", () => {
		const section = renderFiltered(
			makeColumn({ cards: [makeCard(1), makeCard(2)] }),
			() => false,
		);

		expect(within(section).getByText("No matching cards")).toBeTruthy();
		expect(within(section).queryByText("Nothing here yet.")).toBeNull();
	});

	it("keeps the empty column message for a column with no cards", () => {
		const section = renderFiltered(makeColumn({ cards: [] }), () => false);

		expect(within(section).getByText("Nothing here yet.")).toBeTruthy();
		expect(within(section).queryByText("No matching cards")).toBeNull();
	});

	it("stacks a Done column by its matching cards only", () => {
		const section = renderFiltered(
			makeColumn({
				title: "Done",
				isDone: true,
				statusRole: "in_progress" as const,
				cards: [makeCard(1), makeCard(2), makeCard(3)],
			}),
			(card) => card.id !== 1,
		);

		expect(within(section).queryByText("Task 1")).toBeNull();
		expect(within(section).getByText("Task 2")).toBeTruthy();
		expect(
			within(section).getByRole("button", { name: "Show 1 more in Done" }),
		).toBeTruthy();
	});
});

describe("Done completion filter (#381)", () => {
	const SATURDAY = new Date(2026, 11, 19, 15, 0, 0, 0);

	function atLocal(year: number, month: number, day: number, hour = 15) {
		return new Date(year, month, day, hour).toISOString();
	}

	function dateInput(year: number, month: number, day: number) {
		const date = new Date(year, month, day);
		const monthText = String(date.getMonth() + 1).padStart(2, "0");
		const dayText = String(date.getDate()).padStart(2, "0");
		return `${date.getFullYear()}-${monthText}-${dayText}`;
	}

	function doneColumn(cards: Card[], overrides: Partial<Column> = {}) {
		return makeColumn({
			title: "Done",
			isDone: true,
			cards,
			...overrides,
		});
	}

	function card(id: number, doneAt: string | null): Card {
		return { ...makeCard(id), doneAt, title: `Task ${id}` };
	}

	function sectionOf(title: string) {
		return screen.getByRole("heading", { name: title }).closest("section")!;
	}

	function badge(section: HTMLElement) {
		return section.querySelector(".tabular-nums")?.textContent ?? "";
	}

	const PRESET_LABEL: Record<string, string> = {
		semua: "Semua",
		"hari-ini": "Hari ini",
		kemarin: "Kemarin",
		"minggu-ini": "Minggu ini",
		rentang: "Rentang tanggal",
	};

	function choose(preset: string, section?: HTMLElement) {
		const scope = section ? within(section) : screen;
		fireEvent.click(scope.getByRole("button", { name: /^Completion date/ }));
		const label = PRESET_LABEL[preset] ?? preset;
		fireEvent.click(
			screen.getByRole("button", { name: new RegExp(`^${label}$`) }),
		);
	}

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(SATURDAY);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("offers the five completion presets on a Done column only", () => {
		renderColumns([doneColumn([]), makeColumn({ id: 2, title: "Todo" })]);

		const trigger = screen.getByRole("button", { name: "Completion date" });
		expect(trigger.getAttribute("aria-expanded")).toBe("false");
		fireEvent.click(trigger);
		for (const label of [
			"Semua",
			"Hari ini",
			"Kemarin",
			"Minggu ini",
			"Rentang tanggal",
		]) {
			expect(
				screen.getByRole("button", { name: new RegExp(`^${label}$`) }),
			).toBeTruthy();
		}
		expect(
			screen
				.getByRole("button", { name: /^Semua$/ })
				.getAttribute("aria-pressed"),
		).toBe("true");
		expect(
			within(sectionOf("Todo")).queryByRole("button", {
				name: /^Completion date/,
			}),
		).toBeNull();
	});

	it("filters Hari ini to the local day and counts both stacked cards", () => {
		renderColumns([
			doneColumn([
				card(1, atLocal(2026, 11, 19)),
				card(2, atLocal(2026, 11, 19, 9)),
				card(3, atLocal(2026, 11, 18)),
				card(4, null),
			]),
		]);
		const section = sectionOf("Done");
		choose("hari-ini");

		expect(within(section).getByText("Task 1")).toBeTruthy();
		expect(within(section).queryByText("Task 2")).toBeNull();
		expect(within(section).queryByText("Task 3")).toBeNull();
		expect(within(section).queryByText("Task 4")).toBeNull();
		expect(
			within(section).getByRole("button", { name: "Show 1 more in Done" }),
		).toBeTruthy();
		expect(badge(section)).toBe("2");
	});

	it("shows Friday for Kemarin and hides Saturday and a missing time", () => {
		renderColumns([
			doneColumn([
				card(1, atLocal(2026, 11, 18)),
				card(2, atLocal(2026, 11, 19)),
				card(3, null),
			]),
		]);
		choose("kemarin");
		const section = sectionOf("Done");

		expect(within(section).getByText("Task 1")).toBeTruthy();
		expect(within(section).queryByText("Task 2")).toBeNull();
		expect(within(section).queryByText("Task 3")).toBeNull();
		expect(badge(section)).toBe("1");
	});

	it("keeps Minggu ini from Monday through today, not through Sunday night", () => {
		renderColumns([
			doneColumn([
				card(1, atLocal(2026, 11, 14)),
				card(2, atLocal(2026, 11, 13)),
				card(3, atLocal(2026, 11, 20)),
			]),
		]);
		choose("minggu-ini");
		const section = sectionOf("Done");

		expect(within(section).getByText("Task 1")).toBeTruthy();
		expect(within(section).queryByText("Task 2")).toBeNull();
		expect(within(section).queryByText("Task 3")).toBeNull();
	});

	it("restores every card and the full count when Semua is selected again", () => {
		renderColumns([
			doneColumn([
				card(1, atLocal(2026, 11, 19)),
				card(2, atLocal(2026, 11, 18)),
			]),
		]);
		choose("hari-ini");
		choose("semua");
		const section = sectionOf("Done");

		expect(badge(section)).toBe("2");
		fireEvent.click(
			within(section).getByRole("button", { name: "Show 1 more in Done" }),
		);
		expect(within(section).getByText("Task 1")).toBeTruthy();
		expect(within(section).getByText("Task 2")).toBeTruthy();
	});

	it("does not filter until both range dates are set", () => {
		renderColumns([
			doneColumn([
				card(1, atLocal(2026, 11, 18)),
				card(2, atLocal(2026, 11, 19)),
				card(3, null),
			]),
		]);
		choose("rentang");
		fireEvent.change(screen.getByLabelText("Dari"), {
			target: { value: dateInput(2026, 11, 18) },
		});
		const section = sectionOf("Done");

		expect(badge(section)).toBe("3");
		fireEvent.click(
			within(section).getByRole("button", { name: "Show 2 more in Done" }),
		);
		expect(within(section).getByText("Task 2")).toBeTruthy();
		expect(within(section).getByText("Task 3")).toBeTruthy();
	});

	it("matches a finished range to those local days", () => {
		renderColumns([
			doneColumn([
				card(1, atLocal(2026, 11, 18)),
				card(2, atLocal(2026, 11, 19)),
				card(3, null),
			]),
		]);
		choose("rentang");
		const day = dateInput(2026, 11, 18);
		fireEvent.change(screen.getByLabelText("Dari"), {
			target: { value: day },
		});
		fireEvent.change(screen.getByLabelText("Sampai"), {
			target: { value: day },
		});
		const section = sectionOf("Done");

		expect(within(section).getByText("Task 1")).toBeTruthy();
		expect(within(section).queryByText("Task 2")).toBeNull();
		expect(within(section).queryByText("Task 3")).toBeNull();
	});

	it("shows nothing when the range is inverted", () => {
		renderColumns([
			doneColumn([
				card(1, atLocal(2026, 11, 19)),
				card(2, atLocal(2026, 11, 18)),
			]),
		]);
		choose("rentang");
		fireEvent.change(screen.getByLabelText("Dari"), {
			target: { value: dateInput(2026, 11, 20) },
		});
		fireEvent.change(screen.getByLabelText("Sampai"), {
			target: { value: dateInput(2026, 11, 18) },
		});
		const section = sectionOf("Done");

		expect(within(section).getByText("No matching cards")).toBeTruthy();
		expect(badge(section)).toBe("0");
	});

	it("counts the intersection while a date filter is on, and the full column for Semua", () => {
		const cards = [
			card(1, atLocal(2026, 11, 19)),
			card(2, atLocal(2026, 11, 19, 9)),
			card(3, atLocal(2026, 11, 18)),
			card(4, null),
		];
		renderColumns([doneColumn(cards)], undefined, (item) => item.id !== 2);
		const section = sectionOf("Done");

		expect(badge(section)).toBe("4");
		expect(within(section).queryByText("Task 2")).toBeNull();
		fireEvent.click(
			within(section).getByRole("button", { name: "Show 2 more in Done" }),
		);
		expect(within(section).getByText("Task 1")).toBeTruthy();
		expect(within(section).getByText("Task 3")).toBeTruthy();
		expect(within(section).getByText("Task 4")).toBeTruthy();

		choose("hari-ini", section);
		expect(within(section).getByText("Task 1")).toBeTruthy();
		expect(within(section).queryByText("Task 2")).toBeNull();
		expect(within(section).queryByText("Task 3")).toBeNull();
		expect(within(section).queryByText("Task 4")).toBeNull();
		expect(badge(section)).toBe("1");
	});

	it("keeps the WIP breach color when the date filter leaves one card", () => {
		renderColumns([
			doneColumn(
				[
					card(1, atLocal(2026, 11, 19)),
					card(2, atLocal(2026, 11, 18)),
					card(3, null),
				],
				{ wipLimit: 2, color: SWATCHES[0] },
			),
		]);
		choose("hari-ini");
		const section = sectionOf("Done");

		expect(screen.getByText("1 / 2").getAttribute("title")).toBe(
			"WIP limit exceeded",
		);
		expect(within(section).getByText("WIP limit exceeded:")).toBeTruthy();
		expect(section.classList.contains("bg-error-100/40")).toBe(true);
	});

	it("filters one Done column without hiding cards in the other", () => {
		renderColumns([
			doneColumn([card(1, atLocal(2026, 11, 18))], { id: 1, title: "Done" }),
			doneColumn([card(2, atLocal(2026, 11, 18))], {
				id: 2,
				title: "Also done",
			}),
		]);
		choose("hari-ini", sectionOf("Done"));

		expect(within(sectionOf("Done")).queryByText("Task 1")).toBeNull();
		expect(within(sectionOf("Also done")).getByText("Task 2")).toBeTruthy();
		expect(
			within(sectionOf("Also done")).getByRole("button", {
				name: "Completion date",
			}),
		).toBeTruthy();
	});
});
