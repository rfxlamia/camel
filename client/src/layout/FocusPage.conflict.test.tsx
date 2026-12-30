// #363 review finding: with the no-session picker open, another tab can start
// a session first. Picking a different task then gets 409 session_active and
// the provider adopts the other session. The "Switch focus?" prompt for the
// picked task must survive that, using the real FocusSessionProvider and
// picker rather than mocked focus callbacks. It sits in layout/ because new
// files may not go under pages/ and feature modules may not import a page.
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeFocusSession } from "../shared/focusFixtures.test-support";
import type { FocusSession, User } from "../types";

const {
	mockFocusGet,
	mockFocusPost,
	mockFocusPatch,
	mockListMyWork,
	mockGetCard,
	mockNavigate,
	mockShowToast,
} = vi.hoisted(() => ({
	mockFocusGet: vi.fn(),
	mockFocusPost: vi.fn(),
	mockFocusPatch: vi.fn(),
	mockListMyWork: vi.fn(),
	mockGetCard: vi.fn(),
	mockNavigate: vi.fn(),
	mockShowToast: vi.fn(),
}));

vi.mock("../api", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../api")>();
	return {
		...actual,
		api: Object.assign(actual.api, {
			listMyWork: (...a: unknown[]) => mockListMyWork(...a),
			getCard: (...a: unknown[]) => mockGetCard(...a),
			focus: {
				...actual.api.focus,
				get: (...a: unknown[]) => mockFocusGet(...a),
				post: (...a: unknown[]) => mockFocusPost(...a),
				patch: (...a: unknown[]) => mockFocusPatch(...a),
			},
		}),
	};
});

const WORKSPACE_ID = 3;
const user: User = {
	id: 7,
	username: "ana",
	displayName: "Ana",
	emailVerified: true,
	needsUsername: false,
};

// One stable object, as the real context's setters are stable; a fresh
// setter each render would make the provider reload the session.
const workspace = {
	activeWorkspaceId: WORKSPACE_ID,
	user,
	focusModeEnabled: true,
	focusSessionHydrated: true,
	hasActiveFocusSession: false,
	setHasActiveFocusSession: () => undefined,
	setFocusSessionHydrated: () => undefined,
};
vi.mock("../shared/WorkspaceContext", () => ({
	useWorkspace: () => workspace,
}));

const unsubscribe = () => () => undefined;
const board = {
	subscribeFocusEvents: unsubscribe,
	subscribeCardEvents: unsubscribe,
	subscribeTrackerEvents: unsubscribe,
	subscribeMembershipEvents: unsubscribe,
};
vi.mock("../features/board", () => ({
	useBoard: () => board,
}));

const noSearch = { rows: [], loading: false, error: false };
vi.mock("../features/search", () => ({
	useSearchResults: () => noSearch,
}));

vi.mock("../shared/ToastContext", () => ({
	useShowToast: () => mockShowToast,
}));

vi.mock("react-router", async (importOriginal) => {
	const actual = await importOriginal<typeof import("react-router")>();
	return { ...actual, useNavigate: () => mockNavigate };
});

import { ApiError } from "../api";
import { FocusSessionProvider } from "../features/focus";
import FocusPage from "../pages/FocusPage";

const PICKED = { id: 481, title: "Fix the login form" };
const OTHER = { id: 500, title: "Task from the other tab" };

const otherTabSession: FocusSession = makeFocusSession({
	id: 9,
	columnId: 1,
	taskId: OTHER.id,
	version: 4,
});

function renderPage() {
	return render(
		<FocusSessionProvider>
			<FocusPage />
		</FocusSessionProvider>,
	);
}

async function pickTheListedTask() {
	fireEvent.click(
		await screen.findByRole("button", { name: new RegExp(PICKED.title) }),
	);
}

beforeEach(() => {
	for (const mock of [
		mockFocusGet,
		mockFocusPost,
		mockFocusPatch,
		mockListMyWork,
		mockGetCard,
		mockNavigate,
		mockShowToast,
	]) {
		mock.mockReset();
	}
	mockFocusGet.mockResolvedValue({ session: null });
	mockListMyWork.mockResolvedValue({
		items: [{ id: PICKED.id, key: "CAM-1", title: PICKED.title, columnId: 1 }],
		nextCursor: null,
	});
	mockGetCard.mockImplementation(async (_ws: number, id: number) => ({
		title: id === PICKED.id ? PICKED.title : OTHER.title,
		description: "",
	}));
});

afterEach(cleanup);

describe("FocusPage picker when another tab already started a session (#363)", () => {
	beforeEach(() => {
		mockFocusPost.mockRejectedValueOnce(
			new ApiError(
				"Conflict",
				409,
				"session_active",
				undefined,
				undefined,
				otherTabSession,
			),
		);
	});

	it("asks Switch focus? and switches to the picked task on confirm", async () => {
		renderPage();
		await pickTheListedTask();

		const dialog = await screen.findByRole("dialog", { name: "Switch focus" });
		mockFocusPost.mockResolvedValueOnce({
			session: makeFocusSession({
				id: 10,
				columnId: 1,
				taskId: PICKED.id,
				version: 1,
			}),
		});
		fireEvent.click(
			within(dialog).getByRole("button", { name: "Switch focus" }),
		);

		await waitFor(() =>
			expect(mockFocusPost).toHaveBeenLastCalledWith(WORKSPACE_ID, {
				action: "switch",
				columnId: 1,
				taskId: PICKED.id,
				version: otherTabSession.version,
				sessionId: otherTabSession.id,
			}),
		);
		expect(
			await screen.findByRole("heading", { name: PICKED.title }),
		).toBeTruthy();
		expect(screen.queryByRole("dialog", { name: "Switch focus" })).toBeNull();
	});

	it("shows the other tab's session after Cancel", async () => {
		renderPage();
		await pickTheListedTask();

		const dialog = await screen.findByRole("dialog", { name: "Switch focus" });
		fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

		expect(
			await screen.findByRole("heading", { name: OTHER.title }),
		).toBeTruthy();
		expect(mockFocusPost).toHaveBeenCalledTimes(1);
	});
});

it("a normal pick with no conflict opens the task without asking (#363)", async () => {
	mockFocusPost.mockResolvedValueOnce({
		session: makeFocusSession({
			id: 11,
			columnId: 1,
			taskId: PICKED.id,
			version: 1,
		}),
	});
	renderPage();
	await pickTheListedTask();

	expect(
		await screen.findByRole("heading", { name: PICKED.title }),
	).toBeTruthy();
	expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
	expect(screen.queryByRole("dialog", { name: "Switch focus" })).toBeNull();
});
