import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkItemSource } from "../../types";

const { mockUseFocusSession, mockShowToast } = vi.hoisted(() => ({
	mockUseFocusSession: vi.fn(),
	mockShowToast: vi.fn(),
}));

vi.mock("./FocusSessionContext", () => ({
	useFocusSession: () => mockUseFocusSession(),
}));

vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => mockShowToast,
}));

import { ApiError } from "../../api";
import { makeFocusSession } from "../../shared/focusFixtures.test-support";
import { useFocusTaskChoice } from "./useFocusTaskChoice";

const live = makeFocusSession({
	id: 9,
	version: 5,
	state: "running",
	source: "board",
	taskId: 10,
});

function Harness({
	onOpened,
	source = "tracker",
	taskId = 77,
}: {
	onOpened: () => void;
	source?: WorkItemSource;
	taskId?: number;
}) {
	const { choose, pending, dialog } = useFocusTaskChoice({ onOpened });
	return (
		<>
			<button
				type="button"
				disabled={pending}
				onClick={() => void choose(source, taskId)}
			>
				Pick
			</button>
			{dialog}
		</>
	);
}

let focus: ReturnType<typeof vi.fn>;
let switchTo: ReturnType<typeof vi.fn>;
let onOpened: ReturnType<typeof vi.fn<() => void>>;

function withSession(session: typeof live | null) {
	mockUseFocusSession.mockReturnValue({ session, focus, switchTo });
}

const sessionActive = (session: typeof live | null = live) =>
	new ApiError(
		"Session active",
		409,
		"session_active",
		undefined,
		undefined,
		session,
	);

beforeEach(() => {
	mockShowToast.mockReset();
	focus = vi.fn().mockResolvedValue(undefined);
	switchTo = vi.fn().mockResolvedValue(undefined);
	onOpened = vi.fn<() => void>();
	withSession(null);
});

afterEach(() => {
	cleanup();
});

describe("useFocusTaskChoice (#363)", () => {
	it("opens the session's own task without calling the server", () => {
		withSession(live);
		render(<Harness onOpened={onOpened} source="board" taskId={10} />);
		fireEvent.click(screen.getByRole("button", { name: "Pick" }));
		expect(onOpened).toHaveBeenCalledTimes(1);
		expect(focus).not.toHaveBeenCalled();
	});

	it("focuses a task when nothing is live", async () => {
		render(<Harness onOpened={onOpened} />);
		fireEvent.click(screen.getByRole("button", { name: "Pick" }));
		await waitFor(() => expect(onOpened).toHaveBeenCalledTimes(1));
		expect(focus).toHaveBeenCalledWith({ source: "tracker", taskId: 77 });
	});

	it("says why a Task of an archived project cannot be focused (#564)", async () => {
		focus.mockRejectedValue(
			new ApiError("This project is archived.", 409, "project_archived"),
		);
		render(<Harness onOpened={onOpened} />);
		fireEvent.click(screen.getByRole("button", { name: "Pick" }));
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(
				"This project is archived.",
				"error",
			),
		);
	});

	it("asks Switch focus? when another task is live, and switches on confirm", async () => {
		withSession(live);
		focus.mockRejectedValue(sessionActive());
		render(<Harness onOpened={onOpened} />);
		fireEvent.click(screen.getByRole("button", { name: "Pick" }));

		const dialog = await screen.findByRole("dialog", { name: "Switch focus" });
		expect(dialog.textContent).toContain("Switch focus?");
		expect(onOpened).not.toHaveBeenCalled();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Switch focus" }));
		});

		expect(switchTo).toHaveBeenCalledWith({
			source: "tracker",
			taskId: 77,
			version: 5,
			sessionId: 9,
		});
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(onOpened).toHaveBeenCalledTimes(1);
	});

	it("leaves the live session alone on Cancel or Escape", async () => {
		withSession(live);
		focus.mockRejectedValue(sessionActive());
		render(<Harness onOpened={onOpened} />);

		fireEvent.click(screen.getByRole("button", { name: "Pick" }));
		fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
		expect(screen.queryByRole("dialog")).toBeNull();

		// act, not findByRole: the dialog attaches its Escape listener in an effect,
		// which can run after the dialog is already in the DOM (#467).
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Pick" }));
		});
		expect(screen.getByRole("dialog")).toBeTruthy();
		fireEvent.keyDown(document, { key: "Escape" });
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(switchTo).not.toHaveBeenCalled();
		expect(onOpened).not.toHaveBeenCalled();
	});

	it("toasts when focus fails, when the switch fails, and when no live session came back", async () => {
		focus.mockRejectedValueOnce(new ApiError("boom", 500));
		render(<Harness onOpened={onOpened} />);
		fireEvent.click(screen.getByRole("button", { name: "Pick" }));
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(
				"Couldn't start focus. Try again.",
				"error",
			),
		);

		mockShowToast.mockReset();
		focus.mockRejectedValueOnce(sessionActive(null));
		fireEvent.click(screen.getByRole("button", { name: "Pick" }));
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(
				"Couldn't start focus. Try again.",
				"error",
			),
		);
		expect(screen.queryByRole("dialog")).toBeNull();

		cleanup();
		mockShowToast.mockReset();
		withSession(live);
		focus.mockRejectedValueOnce(sessionActive());
		switchTo.mockRejectedValueOnce(new ApiError("boom", 500));
		render(<Harness onOpened={onOpened} />);
		fireEvent.click(screen.getByRole("button", { name: "Pick" }));
		await screen.findByRole("dialog");
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Switch focus" }));
		});
		expect(mockShowToast).toHaveBeenCalledWith(
			"Couldn't switch focus. Try again.",
			"error",
		);
		expect(onOpened).not.toHaveBeenCalled();
	});

	async function openDialogThenEndSession() {
		withSession(live);
		focus.mockRejectedValueOnce(sessionActive());
		const { rerender } = render(<Harness onOpened={onOpened} />);
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Pick" }));
		});
		focus.mockClear();
		// The live session is finished in another tab.
		withSession(null);
		rerender(<Harness onOpened={onOpened} />);
		expect(screen.getByRole("dialog", { name: "Switch focus" })).toBeTruthy();
	}

	it("focuses the picked task when the session ended while asking (#487)", async () => {
		await openDialogThenEndSession();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Switch focus" }));
		});
		expect(focus).toHaveBeenCalledTimes(1);
		expect(focus).toHaveBeenCalledWith({ source: "tracker", taskId: 77 });
		expect(switchTo).not.toHaveBeenCalled();
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(onOpened).toHaveBeenCalledTimes(1);
	});

	it("toasts and keeps asking when that focus fails (#487)", async () => {
		await openDialogThenEndSession();
		focus.mockRejectedValueOnce(new ApiError("boom", 500));
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Switch focus" }));
		});
		expect(mockShowToast).toHaveBeenCalledWith(
			"Couldn't switch focus. Try again.",
			"error",
		);
		expect(screen.getByRole("dialog", { name: "Switch focus" })).toBeTruthy();
		expect(onOpened).not.toHaveBeenCalled();
	});
});
