// #362 wave 5a: the ticket intake, username, search and workspace fields render the shared field controls (shared/ui/formControls) and
// keep their names, states and behaviour.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../api", () => ({
	api: { setUsername: vi.fn(), me: vi.fn() },
	ApiError: class ApiError extends Error {},
}));
const mockUseTicketIntakeChat = vi.fn();
vi.mock("./useTicketIntakeChat", () => ({
	useTicketIntakeChat: () => mockUseTicketIntakeChat(),
}));
vi.mock("../features/board", () => ({
	useBoard: () => ({ ticketIntakeEvents: [] }),
}));
vi.mock("./WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 1 }),
}));

import PickUsernamePage from "../pages/PickUsernamePage";
import { PreviewScreen } from "./PreviewScreen";
import { ChatPanel } from "./TicketIntakeChatPanel";

const src = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = (path: string) => readFileSync(join(src, path), "utf8");
const SHARED_UI = /from "(\.\/|\.\.\/|\.\.\/\.\.\/)(shared\/)?ui"/;

function expectClasses(el: Element, ...names: string[]) {
	for (const name of names)
		expect(el.classList.contains(name), name).toBe(true);
}

/** Default shared field: 40px, 14px text (16px on touch), field radius. */
function expectDefaultField(el: Element) {
	expectClasses(
		el,
		"rounded-field",
		"border-field",
		"text-sm",
		"any-pointer-coarse:text-base",
	);
}

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("ticket intake and username fields (C21)", () => {
	it("preview title and description use default shared controls", () => {
		render(
			<PreviewScreen
				draft={{ title: "t", description: "d", type: "Bug" }}
				onConfirm={vi.fn()}
				submitState={{ status: "idle" }}
			/>,
		);
		const title = screen.getByLabelText(/title/i);
		expectDefaultField(title);
		expectClasses(title, "h-10");
		expectDefaultField(screen.getByLabelText(/description/i));
	});

	it("ticket intake reply uses a shared text area", () => {
		mockUseTicketIntakeChat.mockReturnValue({
			messages: [],
			previewReady: false,
			sendMessage: vi.fn(),
			draft: null,
			confirm: vi.fn(),
			editDraft: vi.fn(),
			submitState: "idle",
			resubmit: vi.fn(),
		});
		render(<ChatPanel onClose={vi.fn()} />);
		expectDefaultField(screen.getByRole("textbox"));
	});

	it("username field uses a default shared field", () => {
		render(<PickUsernamePage onComplete={vi.fn()} />);
		const field = screen.getByRole("textbox");
		expectDefaultField(field);
		expectClasses(field, "h-10");
	});
});

describe("search and workspace fields use the shared Input (C21)", () => {
	it.each([
		["features/focus/FocusTaskPicker.tsx", 'variant="toolbar"'],
		["features/search/GlobalSearch.tsx", 'role="combobox"'],
		["layout/sidebar/WorkspaceModals.tsx", "<Input"],
	])("%s renders <Input> from shared ui", (path, marker) => {
		const code = source(path);
		expect(code).toMatch(SHARED_UI);
		expect(code).toContain("<Input");
		expect(code).toContain(marker);
		expect(code).not.toMatch(/<input\b/);
	});

	it("the old field class strings are gone", () => {
		expect(existsSync(join(src, "shared/inputClass.ts"))).toBe(false);
		expect(source("layout/sidebar/shared.tsx")).not.toMatch(
			/export const inputClass/,
		);
		expect(source("features/focus/FocusTaskPicker.tsx")).not.toContain(
			"searchClass",
		);
	});
});
