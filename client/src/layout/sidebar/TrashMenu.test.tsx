// #557: the Trash button and its popover, beside Settings.
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { MobileNav } from "./MobileNav";
import { TrashMenu } from "./TrashMenu";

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
vi.mock("../../features/tracker", () => ({
	TrashList: ({ workspaceId }: { workspaceId: number }) => (
		<button type="button">Restore in {workspaceId}</button>
	),
}));
vi.mock("../../features/settings", () => ({
	useSettingsModal: () => ({ isOpen: false, openSettings: vi.fn() }),
}));
vi.mock("../../features/my-work", () => ({ MyWorkCountBadge: () => null }));
vi.mock("../../features/search", () => ({ SearchButton: () => null }));
vi.mock("../../features/starred", () => ({ StarredSidebar: () => null }));
vi.mock("./WorkspaceSwitcher", () => ({ WorkspaceSwitcher: () => null }));

afterEach(cleanup);

const trash = () => screen.getByRole("button", { name: "Trash" });
const popover = () => screen.queryByRole("dialog", { name: "Trash" });

it("opens beside the rail, keeps focus on re-render and gives it back", () => {
	const view = () => (
		<>
			<TrashMenu buttonClass="" labelClass="hidden" />
			<p>Outside</p>
		</>
	);
	const { rerender } = render(view());
	fireEvent.click(trash());
	expect(trash().getAttribute("aria-expanded")).toBe("true");
	const restore = screen.getByRole("button", { name: "Restore in 1" });
	restore.focus();
	rerender(view());
	expect(document.activeElement).toBe(restore);
	fireEvent.keyDown(restore, { key: "Escape" });
	expect(popover()).toBeNull();
	expect(document.activeElement).toBe(trash());

	fireEvent.click(trash());
	fireEvent.click(screen.getByText("Outside"));
	expect(popover()).toBeNull();
});

it("closes on the menu's backdrop without closing the menu", () => {
	function Menu() {
		const [open, setOpen] = useState(true);
		return (
			<MemoryRouter>
				<MobileNav
					open={open}
					onClose={() => setOpen(false)}
					mode="kanban"
					onModeChange={vi.fn()}
				/>
			</MemoryRouter>
		);
	}
	render(<Menu />);
	const menu = () =>
		screen.queryByRole("dialog", { name: "Workspace navigation" });
	fireEvent.click(trash());
	const backdrop = menu()!.querySelector("[aria-hidden]")!;
	fireEvent.pointerDown(backdrop);
	fireEvent.click(backdrop);
	expect(popover()).toBeNull();
	expect(menu()).not.toBeNull();
});
