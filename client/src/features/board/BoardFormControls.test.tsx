// #362 wave 3: the Board's form controls render the shared field controls
// (shared/ui/formControls) and keep their names, states and validation.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Column } from "../../types";

const mocks = vi.hoisted(() => ({
	api: {
		getWorkspaceMembers: vi.fn(),
	},
}));

vi.mock("../../api", () => ({
	api: mocks.api,
	ApiError: class ApiError extends Error {
		status = 500;
	},
}));

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));

import { AddCardChecklistPopover } from "./AddCardChecklistPopover";
import { AddCardDescriptionPopover } from "./AddCardDescriptionPopover";
import { AddColumn } from "./AddColumn";
import { AssigneePicker } from "./AssigneePicker";
import { CREATE_CHECKLIST_MAX_ITEMS } from "./addCardDetailLimits";
import { BoardToolbar } from "./BoardToolbar";
import CardDateFields from "./CardDateFields";
import { CardDueDateChip } from "./CardDueDateChip";
import ColumnSettings from "./ColumnSettings";

const here = dirname(fileURLToPath(import.meta.url));
const source = (name: string) => readFileSync(join(here, name), "utf8");

const column = {
	id: 12,
	title: "In progress",
	policy: "",
	isDone: false,
	statusRole: "todo",
	isSignable: false,
	signableAssigneeId: null,
	wipLimit: null,
	color: null,
	cards: [],
} as unknown as Column;

function renderSettings(overrides: Partial<Column> = {}) {
	render(
		<ColumnSettings
			column={{ ...column, ...overrides }}
			onUpdateColumn={vi.fn().mockResolvedValue(undefined)}
			onDeleteColumn={vi.fn().mockResolvedValue(undefined)}
			onClose={vi.fn()}
		/>,
	);
}

function expectClasses(el: Element, ...names: string[]) {
	for (const name of names)
		expect(el.classList.contains(name), name).toBe(true);
}

function expectChevron(select: HTMLElement) {
	expect(
		select.parentElement?.querySelectorAll('[data-slot="select-chevron"]'),
	).toHaveLength(1);
}

beforeEach(() => {
	mocks.api.getWorkspaceMembers.mockResolvedValue({
		members: [{ userId: 3, displayName: "Mia", username: "mia" }],
	});
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("Column settings (C13)", () => {
	it("uses compact shared fields for name, WIP limit and policy", () => {
		renderSettings();
		for (const name of ["Column name", "WIP limit (leave empty for none)"]) {
			const field = screen.getByRole(
				name.startsWith("WIP") ? "spinbutton" : "textbox",
				{ name },
			);
			expectClasses(field, "rounded-field", "h-9");
			expect(field.classList.contains("rounded-md")).toBe(false);
		}
		const policy = screen.getByRole("textbox", { name: "Policy" });
		expectClasses(policy, "rounded-field", "resize-y");
	});

	it("gives the Status select the shared chevron", () => {
		renderSettings();
		const status = screen.getByRole("combobox", { name: "Status" });
		expectClasses(status, "rounded-field", "h-9");
		expectChevron(status);
	});

	it("gives the Auto-assign select the shared chevron", async () => {
		renderSettings({ isSignable: true });
		await screen.findByRole("option", { name: "Mia" });
		const select = screen.getByRole("combobox", { name: "Auto-assign to" });
		expectClasses(select, "rounded-field", "h-9");
		expectChevron(select);
	});

	it("uses the default shared field for a new column's title", () => {
		render(<AddColumn onAddColumn={vi.fn().mockResolvedValue(undefined)} />);
		fireEvent.click(screen.getByRole("button", { name: "Add column" }));
		const title = screen.getByPlaceholderText("Column title");
		expectClasses(title, "rounded-field", "h-10");
	});

	it("keeps no local field recipe in the column files", () => {
		for (const file of [
			"ColumnSettings.tsx",
			"ColumnStatusRoleField.tsx",
			"AddColumn.tsx",
		]) {
			const text = source(file);
			expect(text, file).not.toMatch(/input(Base|Ok|Err)Class/);
			expect(text, file).not.toMatch(/\binputClass\b/);
		}
	});
});

describe("Card fields (C14)", () => {
	it("uses compact shared date fields for start and due dates", () => {
		render(
			<CardDateFields
				startDate={null}
				onStartDateChange={vi.fn()}
				dueDate="2026-12-20"
				onDueDateChange={vi.fn()}
			/>,
		);
		for (const name of ["Start date", "Due date"]) {
			const field = screen.getByLabelText(name);
			expect(field.getAttribute("type")).toBe("date");
			expectClasses(field, "rounded-field", "h-9");
		}
	});

	it("uses a compact shared textarea in the add-card description popover", () => {
		const anchorRef = createRef<HTMLDivElement>();
		render(
			<>
				<div ref={anchorRef} />
				<AddCardDescriptionPopover
					open
					anchorRef={anchorRef}
					value=""
					onChange={vi.fn()}
					onClose={vi.fn()}
				/>
			</>,
		);
		const field = screen.getByRole("textbox", { name: "Card description" });
		expectClasses(field, "rounded-field", "resize-y");
	});

	it("keeps the capped checklist field readOnly and aria-disabled on the shared field", () => {
		const anchorRef = createRef<HTMLDivElement>();
		render(
			<>
				<div ref={anchorRef} />
				<AddCardChecklistPopover
					open
					anchorRef={anchorRef}
					items={Array.from(
						{ length: CREATE_CHECKLIST_MAX_ITEMS },
						(_, i) => `Item ${i}`,
					)}
					draft=""
					onDraftChange={vi.fn()}
					onAdd={vi.fn()}
					onRemove={vi.fn()}
					onClose={vi.fn()}
				/>
			</>,
		);
		const field = screen.getByRole("textbox", {
			name: "New checklist item",
		}) as HTMLInputElement;
		expectClasses(field, "rounded-field", "h-9", "aria-disabled:bg-subtle");
		expect(field.readOnly).toBe(true);
		expect(field.getAttribute("aria-disabled")).toBe("true");
	});

	it("uses a compact shared field for the typed due date and keeps it invalid on a bad value", () => {
		render(
			<CardDueDateChip
				dueDate={null}
				overdue={false}
				onChange={vi.fn().mockResolvedValue("saved")}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Due date: not set" }));
		const field = screen.getByLabelText("Due date value");
		expectClasses(field, "rounded-field", "h-9");
		fireEvent.change(field, { target: { value: "not a date" } });
		fireEvent.keyDown(field, { key: "Enter" });
		expect(field.getAttribute("aria-invalid")).toBe("true");
	});

	it("drops the card panel's local field recipe", () => {
		const primitives = source("contextPanelPrimitives.tsx");
		expect(primitives).not.toMatch(/\binputClass\b/);
		expect(primitives).not.toMatch(/input(Base|Ok|Err)Class/);
		const editor = source("ContextPanelEditorView.tsx");
		expect(editor).toMatch(
			/import \{[^}]*\bInput\b[^}]*\bTextarea\b[^}]*\} from "\.\.\/\.\.\/shared\/ui"/,
		);
		expect(editor).not.toMatch(/\binputClass\b/);
		expect(source("CardDateFields.tsx")).not.toMatch(/input(Base|Ok|Err)Class/);
	});
});

describe("New task and assignee controls (C15)", () => {
	it("uses the shared Select for the New task column", () => {
		render(
			<BoardToolbar
				columns={[
					{ ...column, id: 1, title: "Todo" },
					{ ...column, id: 2, title: "Doing" },
				]}
				boardViewMode="board"
				setBoardViewMode={vi.fn()}
				onNewTask={vi.fn()}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "New task" }));
		const select = screen.getByLabelText("Column");
		expect(select.tagName).toBe("SELECT");
		expect((select as HTMLSelectElement).required).toBe(true);
		expectClasses(select, "rounded-field", "h-10");
		expectChevron(select);
	});

	it("draws the assignee field with the shared field shell", () => {
		render(
			<AssigneePicker
				members={
					[
						{ userId: 3, displayName: "Mia", username: "mia" },
						{ userId: 4, displayName: "Sinta", username: "sinta" },
					] as never
				}
				value={[3]}
				onChange={vi.fn()}
			/>,
		);
		const shell = screen.getByRole("combobox").parentElement as HTMLElement;
		expectClasses(shell, "rounded-field", "border-field", "bg-surface");
		for (const raw of ["border-neutral-300", "bg-white", "rounded-md"]) {
			expect(shell.classList.contains(raw), raw).toBe(false);
		}
	});
});
