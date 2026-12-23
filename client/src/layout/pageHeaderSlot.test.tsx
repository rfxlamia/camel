import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PageHeaderPortal } from "./pageHeaderSlot";

vi.mock("../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspace: { name: "Design Workspace" } }),
}));

describe("PageHeaderPortal", () => {
	afterEach(cleanup);

	it("renders inline when no app header slot exists", () => {
		render(
			<MemoryRouter>
				<PageHeaderPortal
					crumbs={[{ label: "Tracker", to: "/tracker" }]}
					title="Project A1"
				/>
			</MemoryRouter>,
		);
		const heading = screen.getByRole("heading", {
			level: 1,
			name: "Project A1",
		});
		expect(heading.closest('[data-testid="page-header-inline"]')).toBeTruthy();
		expect(screen.queryByRole("banner")).toBeNull();
	});

	it("renders a leading element before the identity when inline", () => {
		render(
			<MemoryRouter>
				<PageHeaderPortal
					crumbs={[]}
					title="Project A1"
					leading={<button type="button">Change icon</button>}
				/>
			</MemoryRouter>,
		);
		const inline = screen.getByTestId("page-header-inline");
		const tile = screen.getByRole("button", { name: "Change icon" });
		expect(inline.contains(tile)).toBe(true);
		expect(
			tile.compareDocumentPosition(
				screen.getByRole("heading", { level: 1, name: "Project A1" }),
			) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("keeps an h1 for assistive tech while an editor replaces the title", () => {
		render(
			<MemoryRouter>
				<PageHeaderPortal
					crumbs={[]}
					title="Project A1"
					editor={<input aria-label="Project name" />}
					meta={<span>On track</span>}
				/>
			</MemoryRouter>,
		);
		expect(
			screen.getByRole("heading", { level: 1, name: "Project A1" }).className,
		).toContain("sr-only");
		expect(screen.getByRole("textbox", { name: "Project name" })).toBeTruthy();
		expect(screen.queryByText("On track")).toBeNull();
	});
});
