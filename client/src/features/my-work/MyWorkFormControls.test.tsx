// #362 wave 2: the My Work toolbar and the new-task target controls render
// the shared field controls (shared/ui/formControls) and keep their names,
// states and callbacks.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ColumnField, WorkspaceSelect } from "./MyWorkNewTaskTargetControls";
import MyWorkToolbar from "./MyWorkToolbar";

const here = dirname(fileURLToPath(import.meta.url));
const srcRoot = join(here, "../..");

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return sourceFiles(path);
		return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
	});
}

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

function renderToolbar() {
	const props = {
		scope: "active" as const,
		q: "",
		workspaceId: "" as const,
		source: "" as const,
		workspaces: [
			{ id: 3, name: "Alpha", timezone: null },
			{ id: 5, name: "Beta", timezone: null },
		],
		activeCount: 2,
		allCount: 4,
		onScopeChange: vi.fn(),
		onQueryChange: vi.fn(),
		onWorkspaceChange: vi.fn(),
		onSourceChange: vi.fn(),
	};
	const view = render(<MyWorkToolbar {...props} />);
	return { ...view, props };
}

/** A toolbar-variant shared field: theme toolbar radius, 36px (44px coarse). */
function expectToolbarField(el: HTMLElement) {
	expect(el.className).toContain("rounded-toolbar");
	expect(el.className).toContain("h-9");
	expect(el.className).toContain("any-pointer-coarse:h-11");
	expect(el.className).not.toContain("rounded-full");
	expect(el.className).not.toContain("rounded-md");
}

describe("My Work toolbar (#362 wave 2)", () => {
	it("renders search as a shared toolbar field with a leading icon", () => {
		const { props } = renderToolbar();
		const search = screen.getByRole("searchbox", { name: "Search My Work" });
		expectToolbarField(search);
		expect(search.className).toContain("pl-9");
		fireEvent.change(search, { target: { value: "CAM-1" } });
		expect(props.onQueryChange).toHaveBeenCalledWith("CAM-1");
	});

	it("renders the workspace and source filters as shared toolbar selects", () => {
		const { props } = renderToolbar();
		const workspace = screen.getByRole("combobox", {
			name: "Filter by workspace",
		});
		const source = screen.getByRole("combobox", { name: "Filter by source" });
		for (const select of [workspace, source]) {
			expectToolbarField(select);
			expect(
				select.parentElement?.querySelector('[data-slot="select-chevron"]'),
			).not.toBeNull();
		}
		fireEvent.change(workspace, { target: { value: "5" } });
		expect(props.onWorkspaceChange).toHaveBeenCalledWith(5);
		fireEvent.change(source, { target: { value: "tracker" } });
		expect(props.onSourceChange).toHaveBeenCalledWith("tracker");
	});

	it("keeps the scope segments' pressed state", () => {
		renderToolbar();
		const group = screen.getByRole("group", { name: "My Work scope" });
		expect(
			within(group)
				.getByRole("button", { name: /Active/ })
				.getAttribute("aria-pressed"),
		).toBe("true");
		expect(
			within(group)
				.getByRole("button", { name: /All/ })
				.getAttribute("aria-pressed"),
		).toBe("false");
	});

	it("leaves no radius-class rewrite in client/src and no input atoms in the toolbar", () => {
		const offenders = sourceFiles(srcRoot).filter((file) =>
			/replace\(\s*["'/]rounded/.test(readFileSync(file, "utf8")),
		);
		expect(offenders).toEqual([]);
		expect(readFileSync(join(here, "MyWorkToolbar.tsx"), "utf8")).not.toMatch(
			/input(Base|Ok|Err)Class/,
		);
	});
});

/** A compact shared select: theme field radius, 36px, compact padding. */
function expectCompactSelect(el: HTMLElement) {
	expect(el.className).toContain("rounded-field");
	expect(el.className).toContain("h-9");
	expect(el.className).toContain("px-2.5");
	expect(el.className).toContain("pr-8");
	expect(el.className).not.toContain("rounded-md");
	expect(
		el.parentElement?.querySelector('[data-slot="select-chevron"]'),
	).not.toBeNull();
}

describe("New-task target controls (#362 wave 2)", () => {
	it("renders the workspace picker as a compact shared select", () => {
		const onChange = vi.fn();
		render(
			<WorkspaceSelect
				workspaces={[
					{ id: 3, name: "Alpha" },
					{ id: 5, name: "Beta" },
				]}
				workspaceId={3}
				disabled={false}
				onChange={onChange}
			/>,
		);
		const select = screen.getByRole("combobox", { name: "Workspace" });
		expectCompactSelect(select);
		fireEvent.change(select, { target: { value: "5" } });
		expect(onChange).toHaveBeenCalledWith(5);
	});

	it("passes disabled through to the workspace select", () => {
		render(
			<WorkspaceSelect
				workspaces={[{ id: 3, name: "Alpha" }]}
				workspaceId={3}
				disabled={true}
				onChange={vi.fn()}
			/>,
		);
		expect(
			(screen.getByRole("combobox", { name: "Workspace" }) as HTMLSelectElement)
				.disabled,
		).toBe(true);
	});

	it("renders the column picker as a compact shared select that takes focus on error", () => {
		const columns = {
			status: "ready" as const,
			items: [
				{ id: 2, title: "Doing", position: 1 },
				{ id: 1, title: "Todo", position: 0 },
			],
		};
		const { rerender } = render(
			<ColumnField
				columns={columns as never}
				columnId={1}
				pending={false}
				onChange={vi.fn()}
			/>,
		);
		const select = screen.getByRole("combobox", { name: "Column" });
		expectCompactSelect(select);
		expect(select.hasAttribute("aria-invalid")).toBe(false);
		rerender(
			<ColumnField
				columns={columns as never}
				columnId={1}
				pending={false}
				error="Pick a column"
				onChange={vi.fn()}
			/>,
		);
		expect(select.getAttribute("aria-invalid")).toBe("true");
		expect(select.getAttribute("aria-describedby")).toBe(
			"my-work-new-task-column-error",
		);
		expect(document.activeElement).toBe(select);
	});

	it("drops the old input atoms from the new-task target controls", () => {
		expect(
			readFileSync(join(here, "MyWorkNewTaskTargetControls.tsx"), "utf8"),
		).not.toMatch(/input(Base|Ok|Err)Class/);
	});
});
