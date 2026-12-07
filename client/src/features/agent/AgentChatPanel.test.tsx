// @vitest-environment jsdom
// Characterization tests for AgentChatPanel: pin the transcript, execution log,
// docked actions and composer behavior so the panel can be split and reskinned
// without changing what it does.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AgentChatPanel from "./AgentChatPanel";
import type { AgentBoard, AgentEvent } from "./agentTypes";

vi.mock("./ArtifactCard", () => ({
	default: () => <div data-testid="artifact-card" />,
}));

type Props = ComponentProps<typeof AgentChatPanel>;

const BOARD: AgentBoard = {
	id: 7,
	workspaceId: 1,
	templateId: "research",
	originalIntent: "Research solar panels",
	status: "pending",
	executionStatus: "idle",
	createdAt: "2026-12-01T00:00:00Z",
	columns: [
		{ slug: "a", title: "A" },
		{ slug: "b", title: "B" },
	] as unknown as AgentBoard["columns"],
};

function makeProps(overrides: Partial<Props> = {}): Props {
	return {
		board: null,
		creating: false,
		lastIntent: null,
		followUpMessages: [],
		streamingFollowUpText: "",
		pendingRegenerate: false,
		error: null,
		artifact: null,
		queueState: { isGenerating: false, queue: [] },
		input: "",
		setInput: vi.fn(),
		busy: false,
		inputDisabled: false,
		sendDisabled: false,
		isRunning: false,
		isPending: false,
		isDone: false,
		isFailed: false,
		canFollowUp: false,
		isStreaming: false,
		logEvents: [],
		tokenCount: 0,
		isLogExpanded: false,
		setIsLogExpanded: vi.fn(),
		logEndRef: createRef<HTMLDivElement>() as React.RefObject<HTMLDivElement>,
		activeWorkspaceId: 1,
		onSend: vi.fn(),
		onApprove: vi.fn(),
		onRetryExecution: vi.fn(),
		onConfirmRegenerate: vi.fn(),
		onCancelRegenerate: vi.fn(),
		onResetError: vi.fn(),
		agentArtifactDownloadUrl: "/download",
		...overrides,
	};
}

function renderPanel(overrides: Partial<Props> = {}) {
	const props = makeProps(overrides);
	render(<AgentChatPanel {...props} />);
	return props;
}

afterEach(cleanup);

describe("AgentChatPanel transcript", () => {
	it("shows the intro copy and the research placeholder with no intent", () => {
		renderPanel();
		expect(screen.getByText(/Describe what you want to build/)).toBeTruthy();
		expect(
			screen.getByPlaceholderText("Describe what you want to research..."),
		).toBeTruthy();
		expect(screen.getByText("Conversation")).toBeTruthy();
	});

	it("shows the last intent as the user bubble while creating", () => {
		renderPanel({ lastIntent: "Plan a trip", creating: true });
		expect(screen.getByText("Plan a trip")).toBeTruthy();
		expect(screen.getByText("Agent is thinking")).toBeTruthy();
	});

	it("prefers the board intent and summarises the columns", () => {
		renderPanel({ board: BOARD, lastIntent: "ignored" });
		expect(screen.getByText("Research solar panels")).toBeTruthy();
		expect(screen.queryByText("ignored")).toBeNull();
		expect(
			screen.getByText(
				"Created 2 columns. Review the structure and approve to start execution.",
			),
		).toBeTruthy();
	});

	it("uses the refine copy for a board with no columns", () => {
		renderPanel({ board: { ...BOARD, columns: [] } });
		expect(
			screen.getByText("Board generated. Use the chat below to refine."),
		).toBeTruthy();
	});

	it("keeps ordered-list numbering and renders one pre per fenced block", () => {
		const { container } = render(
			<AgentChatPanel
				{...makeProps({
					board: BOARD,
					followUpMessages: [
						{
							role: "assistant",
							content: "3. Third\n4. Fourth\n\n```ts\nconst x = 1;\n```",
						},
					],
				})}
			/>,
		);
		expect(container.querySelector("ol")?.getAttribute("start")).toBe("3");
		expect(container.querySelectorAll("pre")).toHaveLength(1);
		expect(container.querySelector("pre > code")?.textContent).toContain(
			"const x = 1;",
		);
	});

	it("renders follow-ups with markdown for the assistant and streams text", () => {
		renderPanel({
			board: BOARD,
			followUpMessages: [
				{ role: "user", content: "Add **costs**" },
				{ role: "assistant", content: "Added **costs** column" },
			],
			streamingFollowUpText: "Working on _it_",
		});
		expect(screen.getByText("Add **costs**")).toBeTruthy();
		expect(screen.getByText("costs", { selector: "strong" })).toBeTruthy();
		expect(screen.getByText("it", { selector: "em" })).toBeTruthy();
	});

	it("offers Retry for an error only before a board exists", () => {
		const props = renderPanel({ error: "Boom" });
		expect(screen.getByText("Boom")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(props.onResetError).toHaveBeenCalledTimes(1);
		cleanup();
		renderPanel({ error: "Boom", board: BOARD });
		expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
	});

	it("pluralises the queue indicator", () => {
		renderPanel({ queueState: { isGenerating: true, queue: ["a"] } });
		expect(screen.getByText(/1 message\s+queued/)).toBeTruthy();
		cleanup();
		renderPanel({ queueState: { isGenerating: true, queue: ["a", "b"] } });
		expect(screen.getByText(/2 messages\s+queued/)).toBeTruthy();
	});

	it("shows the artifact card only when done with a board and workspace", () => {
		const artifact = { id: 1 } as unknown as Props["artifact"];
		renderPanel({ board: BOARD, isDone: true, artifact });
		expect(screen.getByTestId("artifact-card")).toBeTruthy();
		cleanup();
		renderPanel({
			board: BOARD,
			isDone: true,
			artifact,
			activeWorkspaceId: null,
		});
		expect(screen.queryByTestId("artifact-card")).toBeNull();
	});
});

describe("AgentChatPanel execution log", () => {
	const events: AgentEvent[] = [
		{ type: "agent.card.started", columnSlug: "research" } as AgentEvent,
		{ type: "agent.card.done", columnSlug: "research" } as AgentEvent,
		{
			type: "agent.card.failed",
			columnSlug: "write",
			error: "timeout",
		} as AgentEvent,
	];

	it("is hidden while idle", () => {
		renderPanel({ board: BOARD });
		expect(screen.queryByText("Execution Log")).toBeNull();
	});

	it("collapses with a running hint and toggles", () => {
		const props = renderPanel({ board: BOARD, isRunning: true });
		const toggle = screen.getByRole("button", { name: /Execution Log/ });
		expect(toggle.getAttribute("aria-expanded")).toBe("false");
		expect(screen.getByText("Running…")).toBeTruthy();
		expect(screen.getByText("Running")).toBeTruthy();
		fireEvent.click(toggle);
		expect(props.setIsLogExpanded).toHaveBeenCalledTimes(1);
	});

	it("lists events and the running token count when expanded", () => {
		renderPanel({
			board: BOARD,
			isRunning: true,
			isStreaming: true,
			isLogExpanded: true,
			tokenCount: 12,
			logEvents: events,
		});
		expect(
			screen
				.getByRole("button", { name: /Execution Log/ })
				.getAttribute("aria-expanded"),
		).toBe("true");
		expect(screen.getByText(/\(12 tokens received\)/)).toBeTruthy();
		expect(screen.getByText(/research complete/)).toBeTruthy();
		expect(screen.getByText(/write failed: timeout/)).toBeTruthy();
		expect(screen.getByText("Streaming...")).toBeTruthy();
	});

	it("shows the complete and failed end states", () => {
		renderPanel({ board: BOARD, isDone: true, isLogExpanded: true });
		expect(screen.getByText("Execution complete")).toBeTruthy();
		cleanup();
		renderPanel({ board: BOARD, isFailed: true, isLogExpanded: true });
		expect(screen.getByText("Execution failed")).toBeTruthy();
	});
});

describe("AgentChatPanel docked actions", () => {
	it("approves a pending board", () => {
		const props = renderPanel({ board: BOARD, isPending: true });
		fireEvent.click(screen.getByRole("button", { name: "Approve & run" }));
		expect(props.onApprove).toHaveBeenCalledTimes(1);
		cleanup();
		renderPanel({ board: BOARD, isPending: true, busy: true });
		const busyButton = screen.getByRole("button", { name: "Approving..." });
		expect((busyButton as HTMLButtonElement).disabled).toBe(true);
	});

	it("confirms or cancels a regenerate", () => {
		const props = renderPanel({ board: BOARD, pendingRegenerate: true });
		expect(
			screen.getByText("That looks like a new topic. Regenerate the board?"),
		).toBeTruthy();
		expect(
			screen.getByPlaceholderText("Waiting for confirmation..."),
		).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Yes, Regenerate" }));
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(props.onConfirmRegenerate).toHaveBeenCalledTimes(1);
		expect(props.onCancelRegenerate).toHaveBeenCalledTimes(1);
	});

	it("retries a failed execution", () => {
		const props = renderPanel({ board: BOARD, isFailed: true });
		expect(screen.getByText("Execution failed.")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Retry execution" }));
		expect(props.onRetryExecution).toHaveBeenCalledTimes(1);
	});

	it("shows no docked action without a board", () => {
		renderPanel({ isPending: true, isFailed: true, pendingRegenerate: true });
		expect(screen.queryByRole("button", { name: "Approve & run" })).toBeNull();
		expect(
			screen.queryByRole("button", { name: "Yes, Regenerate" }),
		).toBeNull();
		expect(
			screen.queryByRole("button", { name: "Retry execution" }),
		).toBeNull();
	});
});

describe("AgentChatPanel composer", () => {
	it("picks the placeholder from the board state", () => {
		renderPanel({ board: BOARD, isRunning: true });
		expect(
			screen.getByPlaceholderText("Execution in progress..."),
		).toBeTruthy();
		cleanup();
		renderPanel({ board: BOARD, canFollowUp: true });
		expect(
			screen.getByPlaceholderText("Follow up about this board..."),
		).toBeTruthy();
		cleanup();
		renderPanel({ board: BOARD });
		expect(screen.getByPlaceholderText("Refine the board...")).toBeTruthy();
	});

	it("forwards typing and sends only when allowed", () => {
		const props = renderPanel({ input: "hi" });
		const input = screen.getByRole("textbox");
		fireEvent.change(input, { target: { value: "hello" } });
		expect(props.setInput).toHaveBeenCalledWith("hello");
		fireEvent.click(screen.getByRole("button", { name: "Send" }));
		expect(props.onSend).toHaveBeenCalledTimes(1);
		cleanup();
		const blocked = renderPanel({ sendDisabled: true, inputDisabled: true });
		const send = screen.getByRole("button", { name: "Send" });
		expect((send as HTMLButtonElement).disabled).toBe(true);
		expect((screen.getByRole("textbox") as HTMLInputElement).disabled).toBe(
			true,
		);
		fireEvent.submit(send.closest("form") as HTMLFormElement);
		expect(blocked.onSend).not.toHaveBeenCalled();
	});
});

describe("AgentChatPanel brief skin", () => {
	const states: Partial<Props>[] = [
		{},
		{ creating: true, lastIntent: "x" },
		{ board: BOARD, isPending: true },
		{ board: BOARD, isRunning: true, isLogExpanded: true },
		{ board: BOARD, isDone: true, isLogExpanded: true },
		{ board: BOARD, isFailed: true, isLogExpanded: true },
		{ board: BOARD, pendingRegenerate: true },
		{ error: "Boom" },
	];

	it("offers no plan or apply action in any state", () => {
		for (const state of states) {
			renderPanel(state);
			for (const button of screen.getAllByRole("button")) {
				expect(button.textContent ?? "").not.toMatch(/plan|apply/i);
				expect(button.getAttribute("aria-label") ?? "").not.toMatch(
					/plan|apply/i,
				);
			}
			cleanup();
		}
	});

	it("uses the primary and secondary button atoms", () => {
		renderPanel({ board: BOARD, isPending: true });
		const approve = screen.getByRole("button", { name: "Approve & run" });
		expect(approve.className).toContain("bg-ink");
		expect(approve.className).toContain("rounded-full");
		cleanup();
		renderPanel({ board: BOARD, pendingRegenerate: true });
		const cancel = screen.getByRole("button", { name: "Cancel" });
		expect(cancel.className).toContain("border-neutral-200");
		expect(cancel.className).toContain("bg-white");
		expect(cancel.className).toContain("text-ink");
		cleanup();
		renderPanel({ error: "Boom" });
		expect(screen.getByRole("button", { name: "Retry" }).className).toContain(
			"text-sm",
		);
	});

	it("keeps text-bearing tints opaque", () => {
		for (const state of [
			{ board: BOARD, isPending: true },
			{ board: BOARD, pendingRegenerate: true },
			{ board: BOARD, isFailed: true },
			{ queueState: { isGenerating: true, queue: ["a"] } },
		] as Partial<Props>[]) {
			const { container } = render(<AgentChatPanel {...makeProps(state)} />);
			expect(container.innerHTML).not.toMatch(/bg-[a-z]+-100\/\d+/);
			cleanup();
		}
	});

	it("frames the rail with an icon tile and a round send button", () => {
		const { container } = render(<AgentChatPanel {...makeProps()} />);
		const rail = container.firstElementChild as HTMLElement;
		expect(rail.className).toContain("bg-neutral-50");
		expect(container.querySelector(".bg-primary-100.rounded-md")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Send" }).className).toContain(
			"rounded-full",
		);
	});
});
