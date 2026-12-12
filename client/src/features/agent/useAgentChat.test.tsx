import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentBoard, AgentEvent } from "../../types";
import { getStreamingFollowUpText, useAgentChat } from "./useAgentChat";

const mocks = vi.hoisted(() => ({
	send: vi.fn(),
	get: vi.fn(),
}));
vi.mock("../../api", () => ({
	api: { sendAgentBoardMessage: mocks.send, getAgentBoard: mocks.get },
}));

const FOLLOW_UP = "__notfirst__";

function board(
	overrides: Partial<AgentBoard> & { conversations?: unknown } = {},
): AgentBoard {
	return {
		id: 5,
		status: "approved",
		executionStatus: "done",
		originalIntent: "Plan",
		...overrides,
	} as unknown as AgentBoard;
}

function token(text: string, columnSlug = FOLLOW_UP, boardId = 5): AgentEvent {
	return { type: "agent.card.token", token: text, columnSlug, boardId };
}

type Props = { board: AgentBoard | null; events: AgentEvent[] };

function setup(initial: AgentBoard | null, events: AgentEvent[] = []) {
	const boardRef = { current: initial };
	const agentEventsRef = { current: events };
	const fns = {
		createBoard: vi.fn().mockResolvedValue(undefined),
		setBoard: vi.fn(),
		showToast: vi.fn(),
		clearError: vi.fn(),
		clearAgentEvents: vi.fn(),
		clearFollowUpAgentEvents: vi.fn(),
	};
	const hook = renderHook(
		(props: Props) =>
			useAgentChat({
				...fns,
				board: props.board,
				boardRef,
				activeWorkspaceId: 7,
				agentEvents: props.events,
				agentEventsRef,
			}),
		{ initialProps: { board: initial, events } },
	);
	return { ...hook, boardRef, agentEventsRef, fns };
}

async function send(
	result: ReturnType<typeof setup>["result"],
	message: string,
) {
	act(() => result.current.setInput(message));
	await act(async () => {
		result.current.handleSend();
	});
}

beforeEach(() => {
	mocks.send.mockReset().mockResolvedValue({
		explanation: "Noted",
		boardUpdated: false,
	});
	mocks.get.mockReset();
});

describe("getStreamingFollowUpText", () => {
	it("joins only follow-up tokens for the board", () => {
		const events: AgentEvent[] = [
			token("Hel"),
			token("ignored", "backlog"),
			token("other board", FOLLOW_UP, 9),
			{ type: "agent.card.thinking", columnSlug: FOLLOW_UP, boardId: 5 },
			token("lo"),
		];

		expect(getStreamingFollowUpText(events, 5)).toBe("Hello");
	});
});

describe("useAgentChat", () => {
	it("creates a board, then routes a queued message once it exists", async () => {
		let finishCreate: () => void = () => {};
		const { result, boardRef, fns } = setup(null);
		fns.createBoard.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					finishCreate = () => {
						boardRef.current = board({ status: "pending" });
						resolve();
					};
				}),
		);

		await send(result, "  Ship a landing page  ");
		expect(fns.createBoard).toHaveBeenCalledWith("Ship a landing page");
		expect(fns.clearError).toHaveBeenCalled();
		expect(result.current.input).toBe("");
		expect(result.current.lastIntent).toBe("Ship a landing page");

		await send(result, "Add a pricing section");
		expect(result.current.queueState.queue).toEqual(["Add a pricing section"]);
		expect(mocks.send).not.toHaveBeenCalled();

		await act(async () => finishCreate());
		await waitFor(() =>
			expect(mocks.send).toHaveBeenCalledWith(7, 5, "Add a pricing section"),
		);
	});

	it("sends a refinement and reloads the board when it changed", async () => {
		const pending = board({ status: "pending", executionStatus: undefined });
		const updated = board({ status: "pending" });
		mocks.send.mockResolvedValue({ explanation: "Done", boardUpdated: true });
		mocks.get.mockResolvedValue(updated);
		const { result, fns } = setup(pending);

		await send(result, "Tighten scope");

		expect(fns.clearAgentEvents).toHaveBeenCalled();
		expect(mocks.send).toHaveBeenCalledWith(7, 5, "Tighten scope");
		expect(result.current.followUpMessages).toEqual([
			{ role: "assistant", content: "Done" },
		]);
		expect(mocks.get).toHaveBeenCalledWith(7, 5);
		expect(fns.setBoard).toHaveBeenCalledWith(updated);
	});

	it("shows a toast when sending fails", async () => {
		mocks.send.mockRejectedValue(new Error("offline"));
		const { result, fns } = setup(board({ status: "pending" }));

		await send(result, "Hello");

		expect(fns.showToast).toHaveBeenCalledWith(
			"Couldn't send message. Try again.",
			"error",
		);
	});

	it("confirms a pending regeneration and rebuilds the conversation", async () => {
		mocks.send.mockResolvedValueOnce({
			explanation: "This changes direction",
			pendingRegenerate: true,
		});
		const { result, fns } = setup(board());

		await send(result, "Make it a mobile app");
		expect(result.current.pendingRegenerate).toBe(true);
		expect(result.current.inputDisabled).toBe(true);
		expect(result.current.followUpMessages.at(-1)).toEqual({
			role: "assistant",
			content: "This changes direction",
			intent: "NEW_DIRECTION",
		});

		const updated = board({
			conversations: [
				{ role: "system", content: "s" },
				{ role: "assistant", content: "first" },
				{ role: "user", content: "Make it a mobile app" },
				{ role: "tool", content: "skip" },
				{ role: "assistant", content: "Regenerated" },
			],
		});
		mocks.get.mockResolvedValue(updated);
		mocks.send.mockResolvedValueOnce({});
		await act(async () => {
			await result.current.handleConfirmRegenerate();
		});

		expect(fns.clearAgentEvents).toHaveBeenCalled();
		expect(mocks.send).toHaveBeenLastCalledWith(7, 5, {
			action: "confirm_regenerate",
		});
		expect(fns.setBoard).toHaveBeenCalledWith(updated);
		expect(result.current.followUpMessages).toEqual([
			{ role: "user", content: "Make it a mobile app" },
			{ role: "assistant", content: "Regenerated" },
		]);
		expect(result.current.pendingRegenerate).toBe(false);
		expect(result.current.busy).toBe(false);
	});

	it("cancels a pending regeneration and keeps the reply", async () => {
		mocks.send.mockResolvedValueOnce({
			explanation: "New direction?",
			pendingRegenerate: true,
		});
		const { result } = setup(board());
		await send(result, "Switch stack");

		mocks.send.mockResolvedValueOnce({ explanation: "Keeping the plan" });
		await act(async () => {
			await result.current.handleCancelRegenerate();
		});

		expect(mocks.send).toHaveBeenLastCalledWith(7, 5, {
			action: "cancel_regenerate",
		});
		expect(result.current.pendingRegenerate).toBe(false);
		expect(result.current.followUpMessages.at(-1)).toEqual({
			role: "assistant",
			content: "Keeping the plan",
		});
	});

	it("ignores regeneration actions when nothing is pending", async () => {
		const { result } = setup(board());

		await act(async () => {
			await result.current.handleConfirmRegenerate();
			await result.current.handleCancelRegenerate();
		});

		expect(mocks.send).not.toHaveBeenCalled();
	});

	it("keeps the streamed reply before the next follow-up on a done board", async () => {
		const events = [token("Earlier "), token("reply")];
		const { result, fns } = setup(board(), events);

		await send(result, "Next question");

		expect(result.current.followUpMessages.slice(0, 2)).toEqual([
			{ role: "assistant", content: "Earlier reply" },
			{ role: "user", content: "Next question" },
		]);
		expect(fns.clearFollowUpAgentEvents).toHaveBeenCalled();
		expect(fns.clearAgentEvents).not.toHaveBeenCalled();
	});

	it("uses the streamed text for a streamed reply without duplicating it", async () => {
		const events = [token("Streamed answer")];
		mocks.send.mockResolvedValue({
			explanation: "fallback",
			streamed: true,
		});
		const { result, agentEventsRef, fns } = setup(
			board({ status: "pending", executionStatus: undefined }),
			events,
		);
		agentEventsRef.current = events;

		await send(result, "First");
		await send(result, "Second");

		const replies = result.current.followUpMessages.filter(
			(m) => m.role === "assistant",
		);
		expect(replies).toEqual([
			{ role: "assistant", content: "Streamed answer" },
		]);
		expect(fns.clearFollowUpAgentEvents).toHaveBeenCalled();
	});

	it("does not send blank input", async () => {
		const { result, fns } = setup(board());

		await send(result, "   ");

		expect(mocks.send).not.toHaveBeenCalled();
		expect(fns.createBoard).not.toHaveBeenCalled();
	});

	it("derives run state, log events and the live follow-up bubble", () => {
		const events: AgentEvent[] = [
			{ type: "agent.card.started", columnSlug: "build", boardId: 5 },
			token("chunk", "build"),
			{ type: "agent.card.thinking", columnSlug: "build", boardId: 5 },
			token("Live reply"),
		];
		const { result } = setup(board({ executionStatus: "running" }), events);

		expect(result.current.isRunning).toBe(true);
		expect(result.current.isLogExpanded).toBe(true);
		expect(result.current.isStreaming).toBe(true);
		expect(result.current.logEvents.map((e) => e.type)).toEqual([
			"agent.card.started",
		]);
		expect(result.current.tokenCount).toBe(1);
		expect(result.current.columnAgentEvents).toHaveLength(3);
		expect(result.current.streamingFollowUpText).toBe("Live reply");
		expect(result.current.inputDisabled).toBe(true);
	});

	it("enables send only once a pending board has input", () => {
		const { result } = setup(
			board({ status: "pending", executionStatus: undefined }),
		);

		expect(result.current.isPending).toBe(true);
		expect(result.current.sendDisabled).toBe(true);
		act(() => result.current.setInput("x"));
		expect(result.current.sendDisabled).toBe(false);
	});

	it("clears follow-up state when the board goes away", async () => {
		mocks.send.mockResolvedValueOnce({
			explanation: "Change?",
			pendingRegenerate: true,
		});
		const loaded = board({
			conversations: [
				{ role: "system", content: "s" },
				{ role: "assistant", content: "first" },
				{ role: "user", content: "Earlier" },
			],
		});
		const { result, rerender } = setup(loaded);
		expect(result.current.followUpMessages).toEqual([
			{ role: "user", content: "Earlier" },
		]);
		await send(result, "Pivot");
		expect(result.current.pendingRegenerate).toBe(true);

		rerender({ board: null, events: [] });

		expect(result.current.followUpMessages).toEqual([]);
		expect(result.current.pendingRegenerate).toBe(false);
	});

	it("resets the queue", async () => {
		const { result, fns } = setup(null);
		fns.createBoard.mockReturnValue(new Promise(() => {}));
		await send(result, "Idea");
		expect(result.current.queueState.isGenerating).toBe(true);

		act(() => result.current.resetQueue());

		expect(result.current.queueState).toEqual({
			isGenerating: false,
			queue: [],
		});
	});
});
