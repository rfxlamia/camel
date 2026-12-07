// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatRuntimeProvider } from "./ChatRuntimeProvider";
import { ChatPanel } from "./ui";

vi.mock("./useChatStream", () => ({
	useChatStream: () => ({
		messages: [],
		retry: vi.fn(),
		canRetry: true,
		overflowError: null,
		overflowMessage: null,
		send: vi.fn(),
		runModelTurn: async function* () {
			yield { content: [{ type: "text" as const, text: "" }] };
		},
	}),
}));

describe("ChatRuntimeProvider", () => {
	afterEach(cleanup);

	beforeEach(() => {
		global.ResizeObserver = class {
			observe() {}
			unobserve() {}
			disconnect() {}
		} as typeof ResizeObserver;
	});

	it("renders assistant-ui primitives without AuiProvider error", () => {
		render(
			<ChatRuntimeProvider threadId="42" workspaceId={7}>
				<ChatPanel />
			</ChatRuntimeProvider>,
		);
		expect(screen.getByPlaceholderText("Message Camel…")).toBeTruthy();
	});

	it("styles the composer with the brief input and primary button atoms", () => {
		render(
			<ChatRuntimeProvider threadId="42" workspaceId={7}>
				<ChatPanel />
			</ChatRuntimeProvider>,
		);
		const input = screen.getByPlaceholderText("Message Camel…");
		expect(input.className).toContain("rounded-md");
		expect(input.className).toContain("border-neutral-500");
		expect(input.className).toContain("bg-white");
		const send = screen.getByRole("button", { name: "Send" });
		expect(send.className).toContain("bg-ink");
		expect(send.className).toContain("rounded-full");
		expect(send.className).toContain("inline-flex");
	});
});
