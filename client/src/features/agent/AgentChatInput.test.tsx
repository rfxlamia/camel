// #362 wave 5a: the agent chat message renders the shared field.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AgentChatInput from "./AgentChatInput";

afterEach(cleanup);

describe("AgentChatInput", () => {
	it("uses a default shared field and stays disableable", () => {
		render(
			<AgentChatInput
				hasBoard={false}
				isRunning={false}
				pendingRegenerate={false}
				canFollowUp={false}
				input=""
				setInput={vi.fn()}
				inputDisabled
				sendDisabled
				onSend={vi.fn()}
			/>,
		);
		const field = screen.getByRole("textbox");
		for (const name of [
			"rounded-field",
			"border-field",
			"h-10",
			"text-sm",
			"any-pointer-coarse:text-base",
			"flex-1",
		])
			expect(field.classList.contains(name), name).toBe(true);
		expect((field as HTMLInputElement).disabled).toBe(true);
	});
});
