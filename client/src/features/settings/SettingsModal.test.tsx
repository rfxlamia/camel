// Settings modal shell (#325): personal and workspace navigation, what each
// panel holds, and how the dialog opens and closes. Section internals are
// stubbed here; their behavior has its own tests.
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockUseWorkspace = vi.fn();
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));
vi.mock("../../shared/ToastContext", () => ({ useShowToast: () => vi.fn() }));

function stub(testId: string) {
	return () => <div data-testid={testId} />;
}
vi.mock("./ProfileDetails", () => ({
	ProfileDetails: stub("profile-details"),
}));
vi.mock("./AvatarSection", () => ({ AvatarSection: stub("avatar") }));
vi.mock("./InviteLinkSection", () => ({
	InviteLinkSection: stub("invite-link"),
}));
vi.mock("./AiTokens", () => ({ AiPanel: stub("ai") }));
vi.mock("./SecurityPanel", () => ({ SecurityPanel: stub("security") }));
vi.mock("./ConnectedAccounts", () => ({
	ConnectedAccounts: stub("connections"),
}));
vi.mock("./PasswordSettings", () => ({ PasswordSettings: stub("password") }));
vi.mock("./InviteMemberSection", () => ({
	InviteMemberSection: ({ focusUsername }: { focusUsername?: boolean }) => (
		<div data-testid="invite" data-focus={String(Boolean(focusUsername))} />
	),
}));
vi.mock("./ManageMembersSection", () => ({ default: stub("members") }));
vi.mock("./TimezoneSection", () => ({ TimezoneSection: () => null }));
vi.mock("./WorkspaceIdentitySection", () => ({
	WorkspaceIdentitySection: stub("identity"),
}));
vi.mock("./WorkloadLimitSection", () => ({
	WorkloadLimitSection: stub("workload"),
}));
vi.mock("./GithubSyncSection", () => ({ GithubSyncSection: stub("github") }));
vi.mock("./DangerZoneSection", () => ({ DangerZoneSection: stub("danger") }));
// Mirrors the real Leave confirm: focus stays on the trigger and Escape is
// handled by a document bubble listener.
vi.mock("./LeaveWorkspaceSection", async () => {
	const { useEffect, useState } = await import("react");
	return {
		default: function LeaveStub() {
			const [open, setOpen] = useState(false);
			useEffect(() => {
				if (!open) return;
				const onKey = (e: KeyboardEvent) => {
					if (e.key === "Escape") setOpen(false);
				};
				document.addEventListener("keydown", onKey);
				return () => document.removeEventListener("keydown", onKey);
			}, [open]);
			return (
				<div data-testid="leave">
					<button type="button" onClick={() => setOpen(true)}>
						Leave workspace
					</button>
					{open && (
						<div role="dialog" aria-modal="true" aria-label="Leave confirm" />
					)}
				</div>
			);
		},
	};
});

import {
	SettingsModalProvider,
	type SettingsSectionId,
	useSettingsModal,
} from "./SettingsModalContext";

import { ThemeProvider } from "./ThemeProvider";

const WORKSPACE_IDS = [
	"invite",
	"members",
	"leave",
	"identity",
	"workload",
	"github",
	"danger",
];

function workspaceState(role = "owner", withWorkspace = true) {
	return {
		user: { id: 1, username: "demo" },
		activeWorkspaceId: withWorkspace ? 7 : null,
		activeWorkspace: withWorkspace
			? { id: 7, name: "Beta WS", role, isPersonal: false, memberCount: 3 }
			: null,
		settings: { boardName: "Board", logoPath: "/logo-beta.png" },
		reloadWorkspaces: vi.fn(),
	};
}

function Opener({
	section,
	focusInvite,
}: {
	section?: SettingsSectionId;
	focusInvite?: boolean;
}) {
	const { openSettings } = useSettingsModal();
	return (
		<button
			type="button"
			onClick={() => openSettings(section, { focusInvite })}
		>
			Open settings
		</button>
	);
}

function open(props: Parameters<typeof Opener>[0] = {}) {
	render(
		<ThemeProvider userId={811}>
			<SettingsModalProvider>
				<Opener {...props} />
			</SettingsModalProvider>
		</ThemeProvider>,
	);
	const opener = screen.getByRole("button", { name: "Open settings" });
	opener.focus();
	fireEvent.click(opener);
	return { opener, dialog: screen.getByRole("dialog", { name: "Settings" }) };
}

function navItem(
	name: "Members" | "Integrations" | "Profile" | "General" | "Appearance",
) {
	const nav = screen.getByRole("navigation", { name: "Settings sections" });
	return within(nav).getByRole("button", { name });
}

function pressKey(key: string, shiftKey = false) {
	fireEvent.keyDown(document.activeElement ?? document.body, {
		key,
		shiftKey,
	});
}

beforeEach(() => mockUseWorkspace.mockReturnValue(workspaceState()));
afterEach(() => {
	cleanup();
	localStorage.removeItem("camel:theme:811");
});

describe("SettingsModal", () => {
	it("uses the selected navigation label as the panel heading", () => {
		const { dialog } = open();
		const nav = within(dialog).getByRole("navigation");
		for (const button of within(nav).getAllByRole("button")) {
			fireEvent.click(button);
			expect(
				within(dialog).getByRole("heading", {
					level: 3,
					name: button.textContent ?? "",
				}),
			).toBeTruthy();
		}
	});

	it("opens on Profile with only personal controls, focus inside", () => {
		const { dialog } = open();
		expect(dialog.classList.contains("bg-elevated")).toBe(true);
		expect(dialog.contains(document.activeElement)).toBe(true);
		expect(
			screen
				.getByRole("group", { name: "Personal" })
				.contains(navItem("Appearance")),
		).toBe(true);
		expect(
			screen
				.getByRole("group", { name: "Workspace" })
				.contains(navItem("General")),
		).toBe(true);
		expect(navItem("Profile").getAttribute("aria-current")).toBe("page");
		expect(navItem("Profile").className).toContain("bg-selected");
		expect(navItem("General").getAttribute("aria-current")).toBeNull();
		expect(navItem("General").className).not.toContain("bg-selected");
		expect(screen.getByTestId("avatar")).toBeTruthy();
		expect(screen.queryByTestId("password")).toBeNull();
		expect(screen.getByRole("button", { name: "Security" })).toBeTruthy();
		for (const id of WORKSPACE_IDS) expect(screen.queryByTestId(id)).toBeNull();
	});

	it("switches to Workspace, highlights it and names the workspace", () => {
		open();
		fireEvent.click(navItem("General"));
		expect(navItem("General").getAttribute("aria-current")).toBe("page");
		expect(navItem("General").className).toContain("bg-selected");
		expect(navItem("Profile").getAttribute("aria-current")).toBeNull();
		for (const id of ["leave", "identity", "workload", "danger"])
			expect(screen.getByTestId(id)).toBeTruthy();
		for (const id of ["invite", "members", "github"])
			expect(screen.queryByTestId(id)).toBeNull();
		expect(screen.queryByTestId("avatar")).toBeNull();
		expect(screen.queryByTestId("password")).toBeNull();
		expect(screen.getByText("Beta WS")).toBeTruthy();
		const logo = screen.getByRole("img", { name: "Beta WS logo" });
		expect(logo.getAttribute("src")).toBe("/logo-beta.png");
		expect(screen.queryByText(/Only workspace owners and admins/)).toBeNull();
	});

	it("shows the read-only notice to members", () => {
		mockUseWorkspace.mockReturnValue(workspaceState("member"));
		open({ section: "workspace" });
		expect(
			screen.getByText("Only workspace owners and admins can edit settings."),
		).toBeTruthy();
	});

	it("keeps Profile usable without an active workspace", () => {
		mockUseWorkspace.mockReturnValue(workspaceState("owner", false));
		open();
		expect(screen.getByTestId("avatar")).toBeTruthy();
		fireEvent.click(navItem("General"));
		expect(
			screen.getByText("Select a workspace to view settings."),
		).toBeTruthy();
	});

	it.each([
		[
			"close button",
			() => fireEvent.click(screen.getByLabelText("Close settings")),
		],
		["Escape", () => pressKey("Escape")],
		[
			"backdrop click",
			() => {
				const backdrop = screen.getByTestId("settings-backdrop");
				fireEvent.mouseDown(backdrop);
				fireEvent.click(backdrop);
			},
		],
	])("closes on %s and returns focus to the opener", (_label, close) => {
		const { opener } = open();
		close();
		expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull();
		expect(document.activeElement).toBe(opener);
	});

	it("keeps the Escape that closes it from background listeners", () => {
		open();
		const background = vi.fn();
		window.addEventListener("keydown", background);
		document.addEventListener("keydown", background);
		pressKey("Escape");
		window.removeEventListener("keydown", background);
		document.removeEventListener("keydown", background);
		expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull();
		expect(background).not.toHaveBeenCalled();
	});

	it("does not close when clicking inside the panel", () => {
		const { dialog } = open();
		fireEvent.click(dialog);
		expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
	});

	it("leaves Escape to a nested confirm and stays open", () => {
		open({ section: "workspace" });
		const trigger = screen.getByRole("button", { name: "Leave workspace" });
		trigger.focus();
		fireEvent.click(trigger);
		expect(screen.getByRole("dialog", { name: "Leave confirm" })).toBeTruthy();
		pressKey("Escape");
		expect(screen.queryByRole("dialog", { name: "Leave confirm" })).toBeNull();
		expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
	});

	it("wraps Tab from the last control back to the first", () => {
		open();
		const close = screen.getByLabelText("Close settings");
		navItem("Integrations").focus();
		// Profile panel stubs have no controls, so Integrations is the last one.
		pressKey("Tab");
		expect(document.activeElement).toBe(close);
		pressKey("Tab", true);
		expect(document.activeElement).toBe(navItem("Integrations"));
	});

	it("does not close when a drag starts in the panel and ends on the backdrop", () => {
		const { dialog } = open();
		fireEvent.mouseDown(dialog);
		fireEvent.click(screen.getByTestId("settings-backdrop"));
		expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
	});

	it("still closes on Escape after the focused control disappears", () => {
		open();
		(document.activeElement as HTMLElement).blur();
		expect(document.activeElement).toBe(document.body);
		const background = vi.fn();
		window.addEventListener("keydown", background);
		fireEvent.keyDown(document.body, { key: "Escape" });
		window.removeEventListener("keydown", background);
		expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull();
		expect(background).not.toHaveBeenCalled();
	});

	it("pulls Tab back into the dialog after focus falls to the page", () => {
		open();
		(document.activeElement as HTMLElement).blur();
		fireEvent.keyDown(document.body, { key: "Tab" });
		expect(document.activeElement).toBe(
			screen.getByLabelText("Close settings"),
		);
		(document.activeElement as HTMLElement).blur();
		fireEvent.keyDown(document.body, { key: "Tab", shiftKey: true });
		expect(document.activeElement).toBe(navItem("Integrations"));
	});

	it("leaves Escape alone when it comes from another overlay outside", () => {
		open();
		const other = document.createElement("div");
		other.setAttribute("data-owns-escape", "");
		const input = document.createElement("input");
		other.appendChild(input);
		document.body.appendChild(other);
		input.focus();
		fireEvent.keyDown(input, { key: "Escape" });
		other.remove();
		expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
	});

	it("separates members and repository controls", () => {
		open();
		fireEvent.click(navItem("Members"));
		expect(screen.getByTestId("members")).toBeTruthy();
		expect(screen.getByTestId("invite")).toBeTruthy();
		expect(screen.queryByTestId("github")).toBeNull();
		fireEvent.click(navItem("Integrations"));
		expect(screen.getByTestId("github")).toBeTruthy();
		for (const id of WORKSPACE_IDS.filter((id) => id !== "github"))
			expect(screen.queryByTestId(id)).toBeNull();
	});
	it("opens Members with invite focus when asked", () => {
		open({ section: "workspace", focusInvite: true });
		expect(navItem("Members").getAttribute("aria-current")).toBe("page");
		expect(screen.getByTestId("invite").dataset.focus).toBe("true");
		fireEvent.click(navItem("Profile"));
		fireEvent.click(navItem("Members"));
		expect(screen.getByTestId("invite").dataset.focus).toBe("false");
	});
});

it("switches personal color mode in place and wraps focus at the selected radio", () => {
	localStorage.setItem("camel:theme:811", "apple");
	const { dialog } = open();
	fireEvent.click(navItem("Appearance"));
	const radio = (name: string) =>
		screen.getByRole<HTMLInputElement>("radio", { name });
	expect(radio("Light").checked).toBe(true);
	fireEvent.click(radio("Dark"));
	expect(document.documentElement.dataset.colorMode).toBe("dark");
	expect(dialog.isConnected).toBe(true);
	radio("Dark").focus();
	pressKey("Tab");
	expect(document.activeElement).toBe(
		screen.getByRole("button", { name: "Close settings" }),
	);
	pressKey("Tab", true);
	expect(document.activeElement).toBe(radio("Dark"));
	fireEvent.click(radio("System"));
	fireEvent.click(navItem("General"));
	expect(screen.queryByRole("radio", { name: "System" })).toBeNull();
	fireEvent.click(navItem("Appearance"));
	expect(radio("System").checked).toBe(true);
	fireEvent.click(radio("Light"));
	expect(document.documentElement.dataset.colorMode).toBe("light");
});
it("hides mode controls for Pastel", () => {
	open();
	fireEvent.click(navItem("Appearance"));
	expect(screen.queryByText("Color mode")).toBeNull();
});

it("keeps the selected Apple mode through a light-only Pastel visit", () => {
	const { dialog } = open({ section: "appearance" });
	const radio = (name: string) =>
		screen.getByRole<HTMLInputElement>("radio", { name });
	expect(radio("Pastel").checked).toBe(true);
	radio("Pastel").focus();
	pressKey("Tab");
	expect(document.activeElement).toBe(
		screen.getByRole("button", { name: "Close settings" }),
	);
	pressKey("Tab", true);
	expect(document.activeElement).toBe(radio("Pastel"));
	fireEvent.click(radio("Apple"));
	fireEvent.click(radio("Dark"));
	fireEvent.click(radio("Pastel"));
	expect(document.documentElement.dataset.colorMode).toBe("light");
	expect(screen.queryByRole("radio", { name: "Dark" })).toBeNull();
	fireEvent.click(radio("Apple"));
	expect(radio("Dark").checked).toBe(true);
	expect(document.documentElement.dataset.colorMode).toBe("dark");
	expect(dialog.isConnected).toBe(true);
});

describe("Kanban compact level", () => {
	const radio = (name: string) =>
		screen.getByRole<HTMLInputElement>("radio", { name });
	afterEach(() => {
		vi.unstubAllGlobals();
		localStorage.removeItem("camel:compact:1:7");
		localStorage.removeItem("camel:compact:2:7");
	});
	it("restores the browser preference separately for each user and workspace", () => {
		open({ section: "appearance" });
		expect(radio("Low").checked).toBe(true);
		fireEvent.click(radio("Medium"));
		expect(radio("Medium").checked).toBe(true);
		fireEvent.click(radio("High"));
		cleanup();
		mockUseWorkspace.mockReturnValue({ ...workspaceState(), user: { id: 2 } });
		open({ section: "appearance" });
		expect(radio("Low").checked).toBe(true);
		fireEvent.click(radio("Medium"));
		cleanup();
		mockUseWorkspace.mockReturnValue({
			...workspaceState(),
			activeWorkspaceId: 8,
		});
		open({ section: "appearance" });
		expect(radio("Low").checked).toBe(true);
		cleanup();
		mockUseWorkspace.mockReturnValue(workspaceState());
		open({ section: "appearance" });
		expect(radio("High").checked).toBe(true);
	});
	it("handles invalid storage and keeps changes scoped during live switches when writes fail", () => {
		localStorage.setItem("camel:compact:1:7", "bad");
		vi.stubGlobal("localStorage", {
			getItem: localStorage.getItem.bind(localStorage),
			setItem() {
				throw new Error("blocked");
			},
		});
		const tree = () => (
			<ThemeProvider userId={811}>
				<SettingsModalProvider>
					<Opener section="appearance" />
				</SettingsModalProvider>
			</ThemeProvider>
		);
		const view = render(tree());
		fireEvent.click(screen.getByText("Open settings"));
		expect(radio("Low").checked).toBe(true);
		fireEvent.click(radio("High"));
		expect(localStorage.getItem("camel:compact:1:7")).toBe("bad");
		mockUseWorkspace.mockReturnValue({
			...workspaceState(),
			activeWorkspaceId: 8,
		});
		view.rerender(tree());
		expect(radio("Low").checked).toBe(true);
		mockUseWorkspace.mockReturnValue(workspaceState());
		view.rerender(tree());
		expect(radio("High").checked).toBe(true);
	});
});
