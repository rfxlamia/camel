import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { MobileNav } from "./MobileNav";

const workspace = vi.hoisted(() => ({
	activeWorkspaceId: 1,
	createWorkspaceOpen: false,
	logout: vi.fn(),
	pendingInvites: [],
	pickerRequired: false,
	remindedInviteIds: [],
	settings: { logoPath: "/logo.png", boardName: "Camel" },
	switchConfirm: { open: false },
}));

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => workspace,
}));
vi.mock("../../features/my-work", () => ({ MyWorkCountBadge: () => null }));
vi.mock("../../features/search", () => ({ SearchButton: () => null }));
vi.mock("../../features/starred", () => ({ StarredSidebar: () => null }));
vi.mock("./WorkspaceSwitcher", () => ({ WorkspaceSwitcher: () => null }));

function Harness() {
	const [open, setOpen] = useState(false);
	return (
		<MemoryRouter>
			<button type="button" onClick={() => setOpen(true)}>
				Open menu
			</button>
			<MobileNav
				open={open}
				onClose={() => setOpen(false)}
				mode="kanban"
				onModeChange={vi.fn()}
			/>
		</MemoryRouter>
	);
}

afterEach(() => {
	cleanup();
	workspace.switchConfirm.open = false;
});

it("focuses the menu and restores the trigger when the browser cancels the dialog", () => {
	render(<Harness />);
	const trigger = screen.getByRole("button", { name: "Open menu" });
	trigger.focus();
	fireEvent.click(trigger);
	const dialog = screen.getByRole("dialog", { name: "Workspace navigation" });
	expect(document.activeElement).toBe(
		screen.getByRole("button", { name: "Close menu" }),
	);
	const handleBackgroundKey = vi.fn();
	window.addEventListener("keydown", handleBackgroundKey, { once: true });
	fireEvent.keyDown(document.activeElement!, { key: "Escape" });
	window.removeEventListener("keydown", handleBackgroundKey);
	expect(handleBackgroundKey).not.toHaveBeenCalled();
	fireEvent(dialog, new Event("cancel", { cancelable: true }));
	expect(
		screen.queryByRole("dialog", { name: "Workspace navigation" }),
	).toBeNull();
	expect(document.activeElement).toBe(trigger);
});

it("closes the drawer when workspace confirmation opens", () => {
	const { rerender } = render(<Harness />);
	fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
	expect(
		screen.getByRole("dialog", { name: "Workspace navigation" }),
	).toBeTruthy();
	workspace.switchConfirm.open = true;
	rerender(<Harness />);
	expect(
		screen.queryByRole("dialog", { name: "Workspace navigation" }),
	).toBeNull();
});
