// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	MockEventSource,
	setupBoardContextApi,
	testUser,
	workspaceA,
} from "./boardContextHarness.test-support";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);
vi.stubGlobal("EventSource", MockEventSource);

import { apiMock } from "../../shared/apiMock.test-support";
import { PresenceProvider } from "../../shared/PresenceContext";
import { ToastProvider } from "../../shared/ToastContext";
import { WorkItemPromptHost } from "../../shared/WorkItemPromptHost";
import { useWorkspace, WorkspaceProvider } from "../../shared/WorkspaceContext";
import { BoardProvider, useBoard } from "./BoardContext";
import { writeShowBoardSubtasks } from "./boardSubtaskPrefs";

function Probe() {
	const { columns, showSubtasks, setShowSubtasks, deleteCard } = useBoard();
	const { switchWorkspace } = useWorkspace();
	return (
		<>
			<output data-testid="shown">{String(showSubtasks)}</output>
			<output data-testid="columns">
				{columns?.map((column) => column.title).join()}
			</output>
			<button type="button" onClick={() => setShowSubtasks(!showSubtasks)}>
				Toggle
			</button>
			<button type="button" onClick={() => void deleteCard(8)}>
				Delete
			</button>
			<button type="button" onClick={() => switchWorkspace(9)}>
				Switch
			</button>
		</>
	);
}

async function renderProbe() {
	await act(async () => {
		render(
			<ToastProvider>
				<WorkspaceProvider user={testUser} onSignedOut={vi.fn()}>
					<PresenceProvider>
						<BoardProvider>
							<Probe />
							<WorkItemPromptHost />
						</BoardProvider>
					</PresenceProvider>
				</WorkspaceProvider>
			</ToastProvider>,
		);
	});
}

const press = (name: string) =>
	act(async () => screen.getByRole("button", { name }).click());
const text = (id: string) => screen.getByTestId(id).textContent;
const lastRequest = () => apiMock.getBoard.mock.lastCall;

beforeEach(() => {
	localStorage.clear();
	localStorage.setItem("activeWorkspaceId", "7");
	MockEventSource.instances = [];
	setupBoardContextApi({
		workspaces: [workspaceA, { ...workspaceA, id: 9, name: "Workspace B" }],
	});
});

afterEach(() => {
	cleanup();
	localStorage.clear();
	vi.clearAllMocks();
});

it("hides Subtasks until the member asks, then remembers it", async () => {
	await renderProbe();
	expect(text("shown")).toBe("false");
	expect(lastRequest()).toEqual([7, { subtasks: false }]);
	const streams = MockEventSource.instances.length;

	await press("Toggle");
	expect(text("shown")).toBe("true");
	expect(lastRequest()).toEqual([7, { subtasks: true }]);
	expect(MockEventSource.instances).toHaveLength(streams);

	cleanup();
	await renderProbe();
	expect(text("shown")).toBe("true");
	expect(lastRequest()).toEqual([7, { subtasks: true }]);
});

it("uses each workspace's own setting from its first request", async () => {
	writeShowBoardSubtasks(9, true);
	await renderProbe();
	apiMock.getBoard.mockClear();
	await press("Switch");
	expect(apiMock.getBoard).toHaveBeenCalled();
	for (const call of apiMock.getBoard.mock.calls)
		expect(call).toEqual([9, { subtasks: true }]);
});

it("drops an answer that was asked for under the other setting", async () => {
	await renderProbe();
	const answers: ((title: string) => void)[] = [];
	apiMock.getBoard.mockImplementation(
		() =>
			new Promise((resolve) => {
				answers.push((title) =>
					resolve({ columns: [{ id: 1, title, cards: [] }] }),
				);
			}),
	);
	await press("Toggle");
	await press("Toggle");
	await act(async () => answers[1]?.("without"));
	await act(async () => answers[0]?.("with"));
	expect(text("columns")).toBe("without");
});

it("follows a card edited on its own page, which sends a tracker event", async () => {
	await renderProbe();
	vi.useFakeTimers();
	try {
		for (const type of ["tracker.updated", "tracker.deleted"]) {
			apiMock.getBoard.mockClear();
			await act(async () => {
				MockEventSource.instances.at(-1)?.onmessage?.({
					data: JSON.stringify({ type, trackerItemId: 5 }),
				});
				await vi.advanceTimersByTimeAsync(200);
			});
			expect(apiMock.getBoard).toHaveBeenCalledOnce();
		}
	} finally {
		vi.useRealTimers();
	}
});

it("offers to complete the Task whose last open Subtask was deleted", async () => {
	const board = await apiMock.getBoard();
	const status = { id: 3, name: "To do", category: "unstarted" };
	const parent = { id: 2, key: "CA-2", title: "Dark mode" };
	apiMock.getBoard.mockResolvedValue({
		...board,
		columns: [
			{ id: 1, title: "To do", cards: [{ id: 8, version: 6, status, parent }] },
		],
	});
	apiMock.getWorkItem.mockResolvedValue({
		...parent,
		status,
		subtasks: { done: 0, total: 0, canceled: 0 },
	});
	apiMock.deleteCard.mockResolvedValue(undefined);
	await renderProbe();
	await press("Delete");
	expect(apiMock.deleteCard).toHaveBeenCalledWith(7, 8, 6);
	expect(
		await screen.findByRole("dialog", { name: "Complete CA-2?" }),
	).toBeTruthy();
	expect(apiMock.updateWorkItem).not.toHaveBeenCalled();
});

it("asks through the Trash route when the card has a key, once per press", async () => {
	const board = await apiMock.getBoard();
	apiMock.getBoard.mockResolvedValue({
		...board,
		columns: [
			{ id: 1, title: "To do", cards: [{ id: 8, key: "CA-8", version: 6 }] },
		],
	});
	let finish = () => {};
	apiMock.trashWorkItem.mockReturnValue(
		new Promise((resolve) => {
			finish = () => resolve({ deleted: { id: 8, key: "CA-8" }, count: 1 });
		}),
	);
	await renderProbe();
	await press("Delete");
	await press("Delete");
	await act(async () => finish());
	expect(apiMock.trashWorkItem).toHaveBeenCalledExactlyOnceWith(7, "CA-8", {
		version: 6,
	});
	expect(apiMock.deleteCard).not.toHaveBeenCalled();
});
