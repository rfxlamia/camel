// #362 wave 4: the Tracker's form controls render the shared field controls
// (shared/ui/formControls) and keep their names, states and validation.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TrackerProject } from "../../types";

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));

import ProjectIconField from "./ProjectIconField";
import ProjectIconPicker from "./ProjectIconPicker";
import TrackerDateFields from "./TrackerDateFields";
import TrackerListToolbar from "./TrackerListToolbar";
import { TrackerMilestoneForm } from "./TrackerMilestoneForm";
import TrackerPhaseEditor from "./TrackerPhaseEditor";
import TrackerProjectCreateModal from "./TrackerProjectCreateModal";
import TrackerProjectHeader from "./TrackerProjectHeader";

const here = dirname(fileURLToPath(import.meta.url));
const source = (name: string) => readFileSync(join(here, name), "utf8");

function expectClasses(el: Element, ...names: string[]) {
	for (const name of names)
		expect(el.classList.contains(name), name).toBe(true);
}

afterEach(() => cleanup());

describe("Tracker form fields (C17)", () => {
	it("uses a compact shared field for a new project's name", () => {
		render(
			<TrackerProjectCreateModal
				workspaceId={7}
				onClose={vi.fn()}
				onCreated={vi.fn()}
			/>,
		);
		const name = screen.getByRole("textbox", { name: "Project name" });
		expectClasses(name, "rounded-field", "h-9");
		expect(name.classList.contains("rounded-md")).toBe(false);
	});

	it("uses a compact shared field to rename a project", () => {
		render(
			<MemoryRouter>
				<TrackerProjectHeader
					project={
						{
							id: 1,
							name: "Onboarding",
							phases: [],
							milestones: [],
						} as unknown as TrackerProject
					}
					items={[]}
					renaming
					nameDraft="Onboarding"
					menuOpen={false}
					onStartRename={vi.fn()}
					onCancelRename={vi.fn()}
					onSaveRename={vi.fn()}
					onNameDraftChange={vi.fn()}
					onMenuOpenChange={vi.fn()}
					onOpenDelete={vi.fn()}
					onOpenIcon={vi.fn()}
					onOpenSettings={vi.fn()}
				/>
			</MemoryRouter>,
		);
		expectClasses(
			screen.getByRole("textbox", { name: "Project name" }),
			"rounded-field",
			"h-9",
		);
	});

	it("uses compact shared fields for a phase's name and subtitle", () => {
		render(
			<TrackerPhaseEditor
				mode="create"
				onSubmit={vi.fn()}
				onCancel={vi.fn()}
			/>,
		);
		for (const name of ["Phase name", "Phase subtitle"]) {
			expectClasses(
				screen.getByRole("textbox", { name }),
				"rounded-field",
				"h-9",
			);
		}
	});

	it("uses default shared fields in the milestone form and keeps them required", () => {
		render(<TrackerMilestoneForm defaultDate="2026-12-19" onAdd={vi.fn()} />);
		fireEvent.click(screen.getByRole("button", { name: "Add milestone" }));
		for (const name of ["Name", "Start date", "End date"]) {
			const field = screen.getByLabelText(name) as HTMLInputElement;
			expectClasses(field, "rounded-field", "h-10");
			expect(field.required, name).toBe(true);
		}
	});

	it("draws the project icon trigger as a compact shared field", () => {
		render(<ProjectIconField value={null} onChange={vi.fn()} />);
		const trigger = screen.getByRole("button", { name: /Icon \(optional\)/ });
		expectClasses(trigger, "rounded-field", "h-9", "border-field");
	});

	it("uses a compact shared field for the icon search", () => {
		render(
			<ProjectIconPicker
				id="icons"
				value={null}
				onSelect={vi.fn()}
				onRemove={vi.fn()}
				onClose={vi.fn()}
			/>,
		);
		const search = screen.getByRole("textbox");
		expectClasses(search, "rounded-field", "h-9");
	});

	it("keeps no local field recipe in the Tracker form files", () => {
		for (const file of [
			"ProjectIconField.tsx",
			"ProjectIconPicker.tsx",
			"TrackerPhaseEditor.tsx",
			"TrackerProjectCreateModal.tsx",
			"TrackerProjectHeader.tsx",
			"TrackerMilestoneForm.tsx",
		]) {
			const text = source(file);
			expect(text, file).not.toMatch(/input(Base|Ok|Err)Class/);
			expect(text, file).not.toMatch(/const fieldClass\b/);
		}
	});
});

describe("Tracker dates and list search (C18)", () => {
	it("uses compact shared date fields in the rail layout", () => {
		render(
			<TrackerDateFields
				layout="rail"
				startDate="2026-12-01"
				endDate="2026-12-19"
				onStartDateChange={vi.fn()}
				onEndDateChange={vi.fn()}
			/>,
		);
		for (const name of ["Start date", "End date"]) {
			const field = screen.getByLabelText(name);
			expect(field.getAttribute("type")).toBe("date");
			expectClasses(field, "rounded-field", "h-9");
		}
	});

	it("gives the chip-layout date chips the theme chip radius", () => {
		render(
			<TrackerDateFields
				startDate="2026-12-01"
				endDate="2026-12-19"
				onStartDateChange={vi.fn()}
				onEndDateChange={vi.fn()}
			/>,
		);
		for (const name of ["Start date", "End date"]) {
			const chip = screen.getByLabelText(name).closest("label") as Element;
			expectClasses(chip, "rounded-chip");
			expect(chip.classList.contains("rounded-full")).toBe(false);
		}
	});

	it("uses the shared toolbar field for the list search", () => {
		render(
			<TrackerListToolbar
				searchLabel="Search items"
				noun="item"
				visibleCount={0}
				search=""
				onSearchChange={vi.fn()}
				createLabel="New item"
				onCreate={vi.fn()}
			/>,
		);
		const search = screen.getByRole("searchbox", { name: "Search items" });
		expectClasses(search, "rounded-toolbar", "h-9", "pl-9");
		expect(search.parentElement?.querySelector("svg")).not.toBeNull();
	});

	it("keeps no local field recipe in the date fields", () => {
		expect(source("TrackerDateFields.tsx")).not.toMatch(
			/input(Base|Ok|Err)Class/,
		);
	});
});
