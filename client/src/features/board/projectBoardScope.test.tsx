// @vitest-environment jsdom
// #472 (R3): a project with its own columns shows them on its Board only.
import { act, cleanup, render, screen } from "@testing-library/react";
import { useState } from "react";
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
import { WorkspaceProvider } from "../../shared/WorkspaceContext";
import type { Column } from "../../types";
import { BoardProvider, useBoard } from "./BoardContext";

const SUPPORT = 5;

const column = (
	id: number,
	title: string,
	projectId: number | null,
): Column => ({
	id,
	title,
	position: id,
	wipLimit: null,
	policy: "",
	isDone: false,
	isSignable: false,
	signableAssigneeId: null,
	color: null,
	statusRole: "backlog",
	projectId,
	cards: [],
});

let own: number[] = [];
const seen: string[] = [];

function Probe() {
	const { columns, setProjectScope } = useBoard();
	const [scope, setScope] = useState<number | null>(null);
	const shown = columns?.map((c) => c.title).join() ?? "none";
	seen.push(`${scope}:${shown}`);
	const open = (id: number | null) => {
		setScope(id);
		setProjectScope?.(id);
	};
	return (
		<>
			<output data-testid="columns">{shown}</output>
			<button type="button" onClick={() => open(SUPPORT)}>
				Support
			</button>
			<button type="button" onClick={() => open(6)}>
				Release
			</button>
			<button type="button" onClick={() => open(null)}>
				Tasks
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
						</BoardProvider>
					</PresenceProvider>
				</WorkspaceProvider>
			</ToastProvider>,
		);
	});
}

const press = (name: string) =>
	act(async () => screen.getByRole("button", { name }).click());
const shown = () => screen.getByTestId("columns").textContent;
const scoped = () =>
	apiMock.getBoard.mock.calls.filter(([, options]) => options?.projectId);

beforeEach(() => {
	localStorage.clear();
	localStorage.setItem("activeWorkspaceId", "7");
	MockEventSource.instances = [];
	setupBoardContextApi({ workspaces: [workspaceA] });
	own = [SUPPORT];
	seen.length = 0;
	apiMock.getBoard.mockImplementation(async (_workspaceId, options) => ({
		columns:
			options?.projectId && own.includes(options.projectId)
				? [column(2, "Inbox", options.projectId)]
				: [column(1, "Todo", null)],
		ownWorkflowProjectIds: own,
	}));
});

afterEach(() => {
	cleanup();
	localStorage.clear();
	vi.clearAllMocks();
});

it("loads and shows a customized project's own columns, then the workspace's", async () => {
	await renderProbe();
	expect(shown()).toBe("Todo");

	await press("Support");
	expect(shown()).toBe("Inbox");
	expect(scoped()[0][1]).toMatchObject({ projectId: SUPPORT });
	// The workspace's columns never show as the project's, nor the reverse.
	expect(seen).not.toContain(`${SUPPORT}:Todo`);

	await press("Tasks");
	expect(shown()).toBe("Todo");
	expect(seen).not.toContain("null:Inbox");
});

it("asks for nothing more on an inheriting project", async () => {
	await renderProbe();
	const before = apiMock.getBoard.mock.calls.length;
	await press("Release");
	expect(shown()).toBe("Todo");
	expect(apiMock.getBoard.mock.calls.length).toBe(before);
	expect(seen).not.toContain("6:none");
});

it("learns of the own columns from the first answer", async () => {
	own = [];
	await renderProbe();
	await press("Support");
	expect(shown()).toBe("Todo");
	own = [SUPPORT];
	await act(async () => {
		MockEventSource.instances[0].onmessage?.({
			data: JSON.stringify({ type: "column.created", actor: { id: 99 } }),
		} as MessageEvent);
		await new Promise((resolve) => setTimeout(resolve, 250));
	});
	expect(shown()).toBe("Inbox");
});
