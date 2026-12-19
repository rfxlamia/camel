// #362 wave 3: the Board's form controls render the shared field controls
// (shared/ui/formControls) and keep their names, states and validation.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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

import { AddColumn } from "./AddColumn";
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
