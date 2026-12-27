// client/src/features/board/ContextPanel.test.tsx (jsdom).
// Proves the DetailsSection server→form sync effect (the one whose deps trip
// biome's useExhaustiveDependencies). Two behaviors must hold:
//   1. A server card refresh (new version) adopts into the form when the draft
//      is clean.
//   2. The same refresh is IGNORED while the user has unsaved edits — the
//      draft is never clobbered.
// useBoard (context), react-router, and api are mocked so the test exercises
// only this component's sync logic.
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	formatCompletionInstant,
	formatRelativeTime,
} from "../../shared/formatting";
import { WorkItemPromptHost } from "../../shared/WorkItemPromptHost";
import { askWorkItemPrompt } from "../../shared/workItemPrompts";
import { moveOf } from "../../shared/workItemServer.test-support";
import type {
	Card,
	Column,
	TrackerPhase,
	TrackerProject,
	TrackerVocabulary,
} from "../../types";

const mockPriorities: TrackerVocabulary[] = [
	{
		id: 10,
		kind: "priority",
		name: "High",
		position: 1024,
		colour: "#f00",
	},
	{
		id: 11,
		kind: "priority",
		name: "Low",
		position: 2048,
		colour: "#00f",
	},
];

const mockLabels: TrackerVocabulary[] = [
	{
		id: 3,
		kind: "label",
		name: "Bug",
		position: 1024,
		colour: "#f00",
	},
];

const mockPhase: TrackerPhase = {
	id: 9,
	projectId: 1,
	name: "Q1",
	subtitle: "",
	startDate: null,
	endDate: null,
	position: 1024,
	version: 1,
	createdAt: "2026-08-01T00:00:00Z",
	updatedAt: "2026-08-01T00:00:00Z",
};

const mockProjects: TrackerProject[] = [
	{
		id: 1,
		name: "Alpha",
		startDate: null,
		endDate: null,
		position: 1024,
		version: 1,
		phases: [mockPhase],
	},
];

const mockUseBoard = vi.fn();
const mockUseWorkspace = vi.fn();
const mockShowToast = vi.fn();
vi.mock("./BoardContext", async (importOriginal) => {
	const actual = await importOriginal<typeof import("./BoardContext")>();
	return {
		...actual,
		useBoard: () => mockUseBoard(),
	};
});
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));
vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => mockShowToast,
}));
vi.mock("../../shared/LoadingCamel", () => ({ default: () => null }));
vi.mock("../../shared/SuccessAnimation", () => ({ default: () => null }));

const mockNavigate = vi.fn();
vi.mock("react-router", () => ({
	Link: ({ to, ...rest }: { to: string }) => <a href={to} {...rest} />,
	useLocation: () => ({ pathname: "/board/card/1", search: "", state: null }),
	useParams: () => ({ cardId: "1" }),
	useNavigate: () => mockNavigate,
}));

const getWorkspaceMembers = vi.fn();
const getCardActivity = vi.fn();
const mockGetHistory = vi.fn();
const listSubtasks = vi.fn();
const listTrackerVocabularies = vi.fn();
const listTrackerProjects = vi.fn();
vi.mock("../../api", async (importOriginal) => ({
	ApiError: (await importOriginal<typeof import("../../api")>()).ApiError,
	api: {
		listCardComments: () => Promise.resolve({ comments: [] }),
		listChecklistItems: () => Promise.resolve({ items: [] }),
		createCardComment: () => Promise.reject(new Error("not used")),
		listSubtasks: (...a: unknown[]) => listSubtasks(...a),
		getWorkspaceMembers: (...a: unknown[]) => getWorkspaceMembers(...a),
		getCardActivity: (...a: unknown[]) => getCardActivity(...a),
		listTrackerVocabularies: (...a: unknown[]) => listTrackerVocabularies(...a),
		listTrackerProjects: (...a: unknown[]) => listTrackerProjects(...a),
		ticketIntake: {
			getHistory: (...a: unknown[]) => mockGetHistory(...a),
		},
	},
}));

const mockOpen = vi.fn();
vi.mock("../../shared/useTicketIntakeChat", async () => {
	const { useState } = await import("react");
	return {
		useTicketIntakeChat: () => {
			const [panelOpen, setPanelOpen] = useState(false);
			return {
				open: (config: unknown) => {
					mockOpen(config);
					setPanelOpen(true);
				},
				close: () => setPanelOpen(false),
				panelOpen,
				activeVariant: "card",
				messages: [],
				sendMessage: vi.fn(),
				previewReady: false,
				draft: null,
			};
		},
	};
});

const mockUseFocusSession = vi.fn();
vi.mock("../focus/FocusSessionContext", () => ({
	useFocusSession: () => mockUseFocusSession(),
}));

import { ApiError } from "../../api";
import { makeFocusSession } from "../../shared/focusFixtures.test-support";
import ContextPanel from "./ContextPanel";

function makeCard(over: Partial<Card>): Card {
	return {
		id: 1,
		columnId: 1,
		title: "Original",
		description: "",
		position: 1024,
		version: 1,
		createdAt: "2026-06-01T00:00:00Z",
		updatedAt: "2026-06-01T00:00:00Z",
		startedAt: null,
		doneAt: null,
		dueDate: null,
		assignees: [],
		...over,
	};
}

function columnsWith(card: Card): Column[] {
	return [
		{
			id: 1,
			title: "Todo",
			position: 1024,
			wipLimit: null,
			policy: "",
			isDone: false,
			statusRole: "backlog" as const,
			isSignable: false,
			signableAssigneeId: null,
			color: null,
			cards: [card],
		},
	];
}

function setBoard(
	card: Card,
	saveCard = vi.fn().mockResolvedValue("saved"),
	refreshTick = 0,
) {
	mockUseWorkspace.mockReturnValue({
		activeWorkspaceId: 1,
		ticketIntakeEnabled: true,
		focusModeEnabled: false,
		setHasUnsavedCardEdits: vi.fn(),
	});
	mockShowToast.mockReset();
	mockUseBoard.mockReturnValue({
		ticketIntakeEvents: [],
		columns: columnsWith(card),
		saveCard,
		deleteCard: vi.fn(),
		refresh: vi.fn().mockResolvedValue(undefined),
		refreshTick,
		cancelScheduledRefresh: vi.fn(),
	});
}

function titleInput(): HTMLInputElement {
	return screen.getByPlaceholderText("Card title") as HTMLInputElement;
}

beforeEach(() => {
	mockUseBoard.mockReset();
	mockNavigate.mockReset();
	mockOpen.mockReset();
	getWorkspaceMembers.mockReset().mockResolvedValue({ members: [] });
	getCardActivity.mockReset().mockResolvedValue({ events: [] });
	mockGetHistory.mockReset().mockResolvedValue({ tickets: [] });
	listTrackerVocabularies.mockReset();
	listTrackerProjects.mockReset();
	listTrackerVocabularies.mockImplementation((_ws: number, kind: string) => {
		if (kind === "priority") return Promise.resolve(mockPriorities);
		if (kind === "label") return Promise.resolve(mockLabels);
		return Promise.resolve([]);
	});
	listTrackerProjects.mockResolvedValue(mockProjects);
});
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("ContextPanel server→form sync", () => {
	it("adopts a server refresh into the form when the draft is clean", async () => {
		setBoard(makeCard({ version: 1, title: "Original" }));
		const { rerender } = render(<ContextPanel />);
		await waitFor(() => expect(titleInput().value).toBe("Original"));

		// Simulate an SSE board refresh: same card id, new version + title.
		setBoard(makeCard({ version: 2, title: "Server Update" }));
		rerender(<ContextPanel />);

		await waitFor(() => expect(titleInput().value).toBe("Server Update"));
	});

	it("preserves an in-progress edit when a server refresh arrives", async () => {
		setBoard(makeCard({ version: 1, title: "Original" }));
		const { rerender } = render(<ContextPanel />);
		await waitFor(() => expect(titleInput().value).toBe("Original"));

		// User starts editing — draft is now dirty.
		fireEvent.change(titleInput(), { target: { value: "My local edit" } });
		expect(titleInput().value).toBe("My local edit");

		// A concurrent server refresh must NOT overwrite the dirty draft.
		setBoard(makeCard({ version: 2, title: "Server Update" }));
		rerender(<ContextPanel />);

		await waitFor(() => expect(getCardActivity).toHaveBeenCalled());
		expect(titleInput().value).toBe("My local edit");
	});
});

describe("ContextPanel of a customized project's card (#472)", () => {
	it("opens it from the workspace Board with its real column name", async () => {
		const card = makeCard({ columnId: 50, title: "Guest" });
		setBoard(card);
		mockUseBoard.mockReturnValue({
			...mockUseBoard(),
			columns: columnsWith(card).map((column) => ({ ...column, cards: [] })),
			guests: [card],
			guestColumns: [{ id: 50, title: "Working", projectId: 1 }],
		});
		render(<ContextPanel />);

		await waitFor(() => expect(titleInput().value).toBe("Guest"));
		expect(
			screen.getByRole("heading", { level: 2, name: "Working" }),
		).toBeTruthy();
		expect(mockNavigate).not.toHaveBeenCalled();
	});
});

describe("ContextPanel Escape (#486)", () => {
	it("closes only the Switch focus? dialog, then the panel on the next Escape", async () => {
		const live = makeFocusSession({ source: "board", taskId: 99 });
		mockUseFocusSession.mockReturnValue({
			session: live,
			focus: vi
				.fn()
				.mockRejectedValue(
					new ApiError(
						"Session active",
						409,
						"session_active",
						undefined,
						undefined,
						live,
					),
				),
			switchTo: vi.fn(),
		});
		setBoard(makeCard({}));
		mockUseWorkspace.mockReturnValue({
			...mockUseWorkspace(),
			focusModeEnabled: true,
		});
		render(<ContextPanel />);
		const entry = await screen.findByRole("button", {
			name: "Focus on this task",
		});
		// act, so the dialog's Escape listener is attached before the key (#467).
		await act(async () => {
			fireEvent.click(entry);
		});

		fireEvent.keyDown(screen.getByRole("dialog", { name: "Switch focus" }), {
			key: "Escape",
		});
		expect(screen.queryByRole("dialog", { name: "Switch focus" })).toBeNull();
		expect(mockNavigate).not.toHaveBeenCalled();

		fireEvent.keyDown(document.body, { key: "Escape" });
		expect(mockNavigate).toHaveBeenCalledWith("/board");
	});

	it("closes only an open property picker", async () => {
		setBoard(makeCard({}));
		render(<ContextPanel />);
		fireEvent.click(await screen.findByRole("button", { name: /priority/i }));
		const search = await screen.findByRole("combobox", { name: /priority/i });
		fireEvent.keyDown(search, { key: "Escape" });
		expect(screen.queryByRole("combobox", { name: /priority/i })).toBeNull();
		expect(mockNavigate).not.toHaveBeenCalled();
	});
});

describe("ContextPanel while a move is asked (#478)", () => {
	const save = () =>
		fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

	it("keeps the panel and its draft when Escape answers no", async () => {
		const saveCard = vi.fn(async () =>
			(await askWorkItemPrompt({
				kind: "move",
				move: moveOf(),
				changed: false,
			}))
				? "saved"
				: "error",
		);
		setBoard(makeCard({ title: "Original" }), saveCard);
		render(
			<>
				<ContextPanel />
				<WorkItemPromptHost />
			</>,
		);
		fireEvent.change(titleInput(), { target: { value: "Edited" } });
		save();
		await screen.findByRole("dialog", { name: "Move CA-8 to Release?" });
		await act(async () => {
			fireEvent.keyDown(document.activeElement!, { key: "Escape" });
		});
		expect(
			screen.queryByRole("dialog", { name: "Move CA-8 to Release?" }),
		).toBeNull();
		expect(mockNavigate).not.toHaveBeenCalled();
		expect(titleInput().value).toBe("Edited");
	});

	it("says that it saves, sends one save, and keeps what is typed meanwhile", async () => {
		let settle: (result: string) => void = () => {};
		const saveCard = vi.fn(
			(_id: number, _patch: object) =>
				new Promise<string>((resolve) => (settle = resolve)),
		);
		setBoard(makeCard({ title: "Original" }), saveCard);
		render(<ContextPanel />);
		const description = screen.getByPlaceholderText("Add details...");
		fireEvent.change(titleInput(), { target: { value: " Edited " } });
		const button = screen.getByRole("button", { name: "Save changes" });
		save();
		expect(button.textContent).toBe("Saving…");
		expect(button.getAttribute("aria-disabled")).toBe("true");
		fireEvent.change(titleInput(), { target: { value: "Edited twice" } });
		fireEvent.change(description, { target: { value: "More" } });
		fireEvent.click(button);
		expect(saveCard).toHaveBeenCalledTimes(1);
		await act(async () => settle("saved"));
		expect(titleInput().value).toBe("Edited twice");
		expect(button.getAttribute("aria-disabled")).toBeNull();
		save();
		expect(saveCard.mock.calls.map(([, patch]) => patch)).toEqual([
			expect.objectContaining({ title: "Edited" }),
			expect.objectContaining({ title: "Edited twice", description: "More" }),
		]);
		await act(async () => settle("error"));
		save();
		expect(saveCard).toHaveBeenCalledTimes(3);
	});
});

describe("ContextPanel Escape in Assignees and Report issue (#505, #506)", () => {
	async function renderEditedCard() {
		getWorkspaceMembers.mockResolvedValue({
			members: [
				{ userId: 1, username: "ana", displayName: "Ana", role: "member" },
				{ userId: 2, username: "budi", displayName: "Budi", role: "member" },
			],
		});
		setBoard(
			makeCard({ assignees: [{ id: 1, username: "ana", displayName: "Ana" }] }),
		);
		// The app shell wraps every page in this focusable <main>.
		render(
			<main tabIndex={-1}>
				<ContextPanel />
			</main>,
		);
		const assignees = await screen.findByPlaceholderText("Add…");
		fireEvent.change(titleInput(), { target: { value: "Unsaved title" } });
		return assignees;
	}

	const memberList = () =>
		screen.queryByRole("listbox", { name: "Workspace members" });
	const chat = () =>
		screen.queryByRole("dialog", { name: "Report issue from card" });

	/** Escape where the browser sends it: the focused element, or the body. */
	const pressEscape = () =>
		fireEvent.keyDown(document.activeElement ?? document.body, {
			key: "Escape",
		});

	function expectPanelKeptThenClosed() {
		expect(mockNavigate).not.toHaveBeenCalled();
		expect(titleInput().value).toBe("Unsaved title");
		pressEscape();
		expect(mockNavigate).toHaveBeenCalledWith("/board");
	}

	async function openChat() {
		const report = screen.getByRole("button", { name: "Report issue" });
		act(() => report.focus());
		// act, so the chat's Escape listener is attached before the key (#467).
		await act(async () => {
			fireEvent.click(report);
		});
		expect(chat()).toBeTruthy();
	}

	it("closes only the member list from the search field", async () => {
		const assignees = await renderEditedCard();
		act(() => assignees.focus());
		expect(memberList()).toBeTruthy();
		pressEscape();
		expect(memberList()).toBeNull();
		expectPanelKeptThenClosed();
	});

	it("closes only the member list from a member in it", async () => {
		const assignees = await renderEditedCard();
		act(() => assignees.focus());
		act(() => screen.getByRole("option", { name: /Budi/ }).focus());
		pressEscape();
		expect(memberList()).toBeNull();
		expectPanelKeptThenClosed();
	});

	it("closes only the member list after removing a chip drops focus", async () => {
		const assignees = await renderEditedCard();
		act(() => assignees.focus());
		const remove = screen.getByRole("button", { name: "Remove Ana" });
		act(() => remove.focus());
		fireEvent.click(remove);
		expect(document.activeElement).toBe(document.body);
		expect(memberList()).toBeTruthy();
		pressEscape();
		expect(memberList()).toBeNull();
		expectPanelKeptThenClosed();
	});

	// Safari doesn't focus a pressed button, and no browser focuses plain text or
	// a scrollbar: focus falls back to <main> between the press and the click.
	it("keeps the member list and its search when a press in it moves focus to <main>", async () => {
		const assignees = await renderEditedCard();
		act(() => assignees.focus());
		fireEvent.change(assignees, { target: { value: "bud" } });
		act(() => screen.getByRole("main").focus());
		expect(memberList()).toBeTruthy();
		expect((assignees as HTMLInputElement).value).toBe("bud");
		fireEvent.click(screen.getByRole("option", { name: /Budi/ }));
		expect(screen.getByRole("button", { name: "Remove Budi" })).toBeTruthy();
	});

	it("closes only the chat while focus is still on Report issue", async () => {
		await renderEditedCard();
		await openChat();
		pressEscape();
		expect(chat()).toBeNull();
		expectPanelKeptThenClosed();
	});

	it("closes only the chat from its message field", async () => {
		await renderEditedCard();
		await openChat();
		act(() => screen.getByLabelText("Your message").focus());
		pressEscape();
		expect(chat()).toBeNull();
		expectPanelKeptThenClosed();
	});

	it("closes the chat on the first Escape when keyboard focus came from the member list", async () => {
		const assignees = await renderEditedCard();
		act(() => assignees.focus());
		await openChat();
		expect(memberList()).toBeNull();
		pressEscape();
		expect(chat()).toBeNull();
		expectPanelKeptThenClosed();
	});
});

describe("ContextPanel dates", () => {
	function startInput(): HTMLInputElement {
		return screen.getByLabelText("Start date") as HTMLInputElement;
	}

	it("edits the start date from a labelled date input and saves it", async () => {
		const saveCard = vi.fn().mockResolvedValue("saved");
		setBoard(makeCard({ version: 5, dueDate: "2026-12-12" }), saveCard);
		render(<ContextPanel />);
		await waitFor(() => expect(startInput().value).toBe(""));
		expect(startInput().type).toBe("date");
		expect((screen.getByLabelText("Due date") as HTMLInputElement).value).toBe(
			"2026-12-12",
		);

		fireEvent.change(startInput(), { target: { value: "2026-12-08" } });
		fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

		await waitFor(() => expect(saveCard).toHaveBeenCalled());
		const patch = saveCard.mock.calls[0]![1];
		expect(patch.startDate).toBe("2026-12-08");
		expect(patch.version).toBe(5);
		expect(patch).not.toHaveProperty("dueDate");
	});

	it("keeps the edited start date when the save fails", async () => {
		const saveCard = vi.fn().mockResolvedValue("error");
		setBoard(makeCard({ dueDate: "2026-12-12" }), saveCard);
		render(<ContextPanel />);
		fireEvent.change(startInput(), { target: { value: "2026-12-20" } });
		fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
		await waitFor(() => expect(saveCard).toHaveBeenCalled());
		expect(startInput().value).toBe("2026-12-20");
	});

	it("adopts a refreshed start date into a clean draft", async () => {
		setBoard(makeCard({ version: 1, startDate: null }));
		const { rerender } = render(<ContextPanel />);
		await waitFor(() => expect(startInput().value).toBe(""));
		setBoard(makeCard({ version: 2, startDate: "2026-12-08" }));
		rerender(<ContextPanel />);
		await waitFor(() => expect(startInput().value).toBe("2026-12-08"));
	});

	it("keeps an edited start date when a refresh arrives", async () => {
		setBoard(makeCard({ version: 1, startDate: null }));
		const { rerender } = render(<ContextPanel />);
		fireEvent.change(startInput(), { target: { value: "2026-12-09" } });
		setBoard(makeCard({ version: 2, startDate: "2026-12-08" }));
		rerender(<ContextPanel />);
		await waitFor(() => expect(getCardActivity).toHaveBeenCalled());
		expect(startInput().value).toBe("2026-12-09");
	});

	function metaText(label: string): string {
		const dd = screen.getByText(label).parentElement?.querySelector("dd");
		if (!dd) throw new Error(`missing value for ${label}`);
		return dd.textContent ?? "";
	}

	it("shows Done as an exact local time and leaves Created relative", async () => {
		const doneAt = "2026-12-19T20:00:00.000Z";
		const card = makeCard({ doneAt });
		setBoard(card);
		render(<ContextPanel />);
		await waitFor(() =>
			expect(metaText("Done")).toBe(formatCompletionInstant(doneAt)),
		);
		expect(metaText("Created")).toBe(formatRelativeTime(card.createdAt));
		expect(metaText("Created")).not.toBe(metaText("Done"));
	});

	it("shows an em dash when the card has no completion time", async () => {
		setBoard(makeCard({ doneAt: null }));
		render(<ContextPanel />);
		await waitFor(() => expect(metaText("Done")).toBe("—"));
		expect(metaText("Done")).not.toBe("just now");
	});
});

describe("ContextPanel activity refresh", () => {
	it("shows an activity load failure and retries the request", async () => {
		getCardActivity.mockRejectedValueOnce(new Error("Offline"));
		setBoard(makeCard({}));
		render(<ContextPanel />);
		expect(await screen.findByText("Couldn't load activity.")).toBeTruthy();
		expect(screen.queryByText("Loading activity...")).toBeNull();
		fireEvent.click(
			screen.getByRole("button", { name: "Retry loading activity" }),
		);
		expect(await screen.findByText("No activity yet.")).toBeTruthy();
	});

	it("refetches activity when the board refresh tick changes", async () => {
		setBoard(makeCard({}), undefined, 0);
		const { rerender } = render(<ContextPanel />);
		await waitFor(() => expect(getCardActivity).toHaveBeenCalledTimes(1));

		setBoard(makeCard({}), undefined, 1);
		rerender(<ContextPanel />);

		await waitFor(() => expect(getCardActivity).toHaveBeenCalledTimes(2));
	});
});

describe("ContextPanel — Report issue prefill", () => {
	it("opens the card-variant chat prefilled with title, description, and a link back to the card", () => {
		setBoard(
			makeCard({
				id: 1,
				title: "Fix login redirect",
				description: "Redirect loops on logout",
			}),
		);
		render(<ContextPanel />);

		fireEvent.click(screen.getByRole("button", { name: /report issue/i }));

		expect(mockOpen).toHaveBeenCalledWith(
			expect.objectContaining({
				variant: "card",
				prefill: expect.objectContaining({
					title: "Fix login redirect",
					description: "Redirect loops on logout",
					cardId: 1,
				}),
			}),
		);
	});
});

describe("ContextPanel — ticket history section", () => {
	it("shows a ticket history load failure and retries the request", async () => {
		mockGetHistory.mockRejectedValueOnce(new Error("Offline"));
		setBoard(makeCard({}));
		render(<ContextPanel />);
		expect(
			await screen.findByText("Couldn't load ticket history."),
		).toBeTruthy();
		expect(screen.queryByText("Loading ticket history...")).toBeNull();
		fireEvent.click(
			screen.getByRole("button", { name: "Retry loading ticket history" }),
		);
		expect(await screen.findByText("No tickets reported yet.")).toBeTruthy();
	});

	it("shows 2 history entries with title, link, and relative time", async () => {
		mockGetHistory.mockResolvedValueOnce({
			tickets: [
				{
					title: "T1",
					issueUrl: "https://linear.app/cam/issue/CAM-1",
					createdAt: "2026-06-30T00:00:00Z",
				},
				{
					title: "T2",
					issueUrl: "https://linear.app/cam/issue/CAM-2",
					createdAt: "2026-06-29T00:00:00Z",
				},
			],
		});
		setBoard(makeCard({ id: 1 }));
		render(<ContextPanel />);

		await waitFor(() => {
			expect(screen.getAllByRole("link", { name: /CAM-/ })).toHaveLength(2);
		});
	});

	it("shows a lightweight empty state when there is no ticket history", async () => {
		mockGetHistory.mockResolvedValueOnce({ tickets: [] });
		setBoard(makeCard({ id: 1 }));
		render(<ContextPanel />);

		await waitFor(() => {
			expect(screen.getByText(/no ticket/i)).toBeTruthy();
		});
	});
});

describe("ContextPanel — taxonomy fields", () => {
	it("includes version and taxonomy ids in save, then adopts baseline after success", async () => {
		const saveCard = vi.fn().mockResolvedValue("saved");
		setBoard(
			makeCard({
				version: 3,
				priority: mockPriorities[1]!,
				labels: [],
				projectId: null,
				phaseId: null,
			}),
			saveCard,
		);
		const { rerender } = render(<ContextPanel />);

		await waitFor(() =>
			expect(screen.getByRole("button", { name: /low/i })).toBeTruthy(),
		);

		fireEvent.click(screen.getByRole("button", { name: /add label/i }));
		fireEvent.click(screen.getByRole("option", { name: "Bug" }));
		fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

		await waitFor(() => expect(saveCard).toHaveBeenCalled());
		await waitFor(() => expect(saveCard.mock.results[0]?.type).toBe("return"));
		const patch = saveCard.mock.calls[0]![1];
		expect(patch.version).toBe(3);
		expect(patch.labelIds).toEqual([3]);
		expect(patch).not.toHaveProperty("statusId");

		// Simulate SSE after successful save — baseline is clean so form adopts.
		setBoard(
			makeCard({
				version: 4,
				priority: mockPriorities[1]!,
				labels: mockLabels,
				projectId: 1,
				phaseId: 9,
			}),
			saveCard,
		);
		rerender(<ContextPanel />);

		await waitFor(() => {
			expect(
				within(screen.getByLabelText("Properties")).getByText("Bug"),
			).toBeTruthy();
		});
		await waitFor(() => {
			expect(screen.getByRole("button", { name: /alpha/i })).toBeTruthy();
		});
	});

	it("shows the project the move dialog ended with, not the one picked (#472)", async () => {
		const rerender: { now?: () => void } = {};
		const saveCard = vi.fn(async () => {
			// The member chose "No project" in the dialog; the board is refreshed
			// before the save returns.
			setBoard(makeCard({ version: 2, projectId: null }), saveCard);
			rerender.now?.();
			return "saved";
		});
		setBoard(makeCard({ version: 1, projectId: null }), saveCard);
		const view = render(<ContextPanel />);
		rerender.now = () => view.rerender(<ContextPanel />);
		fireEvent.click(await screen.findByRole("button", { name: /project/i }));
		fireEvent.click(await screen.findByRole("option", { name: "Alpha" }));
		expect(screen.getByRole("button", { name: /alpha/i })).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

		await waitFor(() =>
			expect(screen.queryByRole("button", { name: /alpha/i })).toBeNull(),
		);
		expect(saveCard).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ projectId: 1 }),
		);
	});

	it("does not overwrite unsaved taxonomy edits on SSE refresh", async () => {
		setBoard(
			makeCard({
				version: 1,
				priority: null,
				labels: [],
			}),
		);
		const { rerender } = render(<ContextPanel />);

		await waitFor(() =>
			expect(screen.getByRole("button", { name: /priority/i })).toBeTruthy(),
		);

		fireEvent.click(screen.getByRole("button", { name: /priority/i }));
		fireEvent.click(screen.getByRole("option", { name: "High" }));

		setBoard(
			makeCard({
				version: 2,
				priority: mockPriorities[1]!,
				labels: mockLabels,
			}),
		);
		rerender(<ContextPanel />);

		await waitFor(() => expect(getCardActivity).toHaveBeenCalled());
		expect(
			within(screen.getByLabelText("Properties")).getByRole("button", {
				name: /high/i,
			}),
		).toBeTruthy();
		expect(
			within(screen.getByLabelText("Properties")).queryByText("Bug"),
		).toBeNull();
	});

	it("retains taxonomy selections when option lists are empty", async () => {
		listTrackerVocabularies.mockResolvedValue([]);
		listTrackerProjects.mockResolvedValue([]);
		setBoard(
			makeCard({
				priority: mockPriorities[0]!,
				labels: mockLabels,
				projectId: 1,
				projectName: "Alpha",
				phaseId: 9,
				phaseName: "Q1",
			}),
		);
		render(<ContextPanel />);

		await waitFor(() =>
			expect(
				within(screen.getByLabelText("Properties")).getByRole("button", {
					name: /high/i,
				}),
			).toBeTruthy(),
		);
		expect(
			within(screen.getByLabelText("Properties")).getByText("Bug"),
		).toBeTruthy();
	});

	it("does not render a status picker in the panel", async () => {
		setBoard(makeCard({}));
		render(<ContextPanel />);
		await waitFor(() =>
			expect(screen.getByRole("button", { name: /priority/i })).toBeTruthy(),
		);
		expect(screen.queryByRole("button", { name: /^status$/i })).toBeNull();
		expect(
			screen.queryByRole("combobox", { name: /change status/i }),
		).toBeNull();
	});
});

describe("ContextPanel — attachment gallery composition", () => {
	it("renders attachment thumbnails and lightbox controls for existing images", () => {
		setBoard(
			makeCard({
				id: 1,
				attachments: [
					{
						id: 1,
						thumbnailUrl: "/api/workspaces/1/cards/1/attachments/1/thumbnail",
						originalUrl: "/api/workspaces/1/cards/1/attachments/1/original",
						downloadUrl:
							"/api/workspaces/1/cards/1/attachments/1/original/download",
						mimeType: "image/png",
						createdAt: "2026-09-05T10:00:00.000Z",
					},
					{
						id: 2,
						thumbnailUrl: "/api/workspaces/1/cards/1/attachments/2/thumbnail",
						originalUrl: "/api/workspaces/1/cards/1/attachments/2/original",
						downloadUrl:
							"/api/workspaces/1/cards/1/attachments/2/original/download",
						mimeType: "image/jpeg",
						createdAt: "2026-09-05T10:01:00.000Z",
					},
				],
			}),
		);
		render(<ContextPanel />);

		expect(
			screen.getByRole("button", { name: "View attachment 1" }),
		).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "View attachment 1" }));
		expect(screen.getByRole("dialog", { name: "Image preview" })).toBeTruthy();
	});
});

describe("ContextPanel — Report issue gated on active workspace (Story 9)", () => {
	it("does not render the Report issue button when activeWorkspaceId is null", () => {
		mockUseWorkspace.mockReturnValue({
			activeWorkspaceId: null,
			ticketIntakeEnabled: true,
			setHasUnsavedCardEdits: vi.fn(),
		});
		mockUseBoard.mockReturnValue({
			ticketIntakeEvents: [],
			columns: columnsWith(makeCard({ id: 1 })),
			saveCard: vi.fn(),
			deleteCard: vi.fn(),
		});
		render(<ContextPanel />);
		expect(screen.queryByRole("button", { name: /report issue/i })).toBeNull();
	});
});

import { SettingsModalProvider, useCompactLevel } from "../settings";

function LevelProbe() {
	return <output aria-label="Compact level">{useCompactLevel().level}</output>;
}
it("edits a hidden empty label through details at High", async () => {
	const save = vi.fn().mockResolvedValue("saved");
	setBoard(makeCard({ labels: [] }), save);
	mockUseWorkspace.mockReturnValue({ ...mockUseWorkspace(), user: { id: 42 } });
	localStorage.setItem("camel:compact:42:1", "High");
	try {
		render(
			<SettingsModalProvider>
				<LevelProbe />
				<ContextPanel />
			</SettingsModalProvider>,
		);
		expect(
			screen.getByRole("status", { name: "Compact level" }).textContent,
		).toBe("High");
		fireEvent.click(await screen.findByRole("button", { name: /add label/i }));
		fireEvent.click(await screen.findByRole("option", { name: "Bug" }));
		fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
		await waitFor(() =>
			expect(save.mock.calls[0]?.[1]).toMatchObject({
				labelIds: [3],
				version: 1,
			}),
		);
	} finally {
		localStorage.removeItem("camel:compact:42:1");
	}
});

describe("ContextPanel Subtasks (#476)", () => {
	const parent = { id: 9, key: "CA-9", title: "Launch" };

	it("lists a Task's Subtasks and offers to add one", async () => {
		listSubtasks.mockResolvedValue([
			{
				...makeCard({ id: 2, key: "CA-2", title: "Copy" }),
				status: { id: 1, name: "Backlog", position: 1, category: "backlog" },
			},
		]);
		setBoard(makeCard({ key: "CA-1" }));
		render(<ContextPanel />);
		const link = await screen.findByRole("link", { name: /CA-2 Copy/ });
		expect(link.getAttribute("href")).toBe("/board/card/1?task=CA-2");
		expect(listSubtasks).toHaveBeenCalledWith(1, "CA-1");
		expect(screen.getByRole("textbox", { name: "Add a Subtask" })).toBeTruthy();
	});

	it("sends a Subtask to its own page instead of the panel", () => {
		setBoard(makeCard({ key: "CA-2", parent }));
		render(<ContextPanel />);
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(mockNavigate).toHaveBeenCalledExactlyOnceWith("/board?task=CA-2", {
			replace: true,
		});
	});
});
