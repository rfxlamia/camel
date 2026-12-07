// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChatMessage } from "./ChatMessage";

describe("ChatMessage", () => {
	it("renders markdown content", () => {
		render(
			<ChatMessage
				role="assistant"
				content="# Title\nBody"
				thinking={null}
				toolTrace={[]}
				attachments={[]}
			/>,
		);
		expect(screen.getByText("Title")).toBeTruthy();
		expect(screen.getByText("Body")).toBeTruthy();
	});

	it("shows ToolTrace with error badge on tool failure", () => {
		const { container } = render(
			<ChatMessage
				role="assistant"
				content="Done"
				thinking={null}
				toolTrace={[
					{ toolName: "web_search", query: "x", errorCode: "RATE_LIMIT" },
				]}
				attachments={[]}
			/>,
		);
		expect(container.textContent).toContain("error");
		fireEvent.click(container.querySelector("button")!);
		expect(container.textContent).toContain("RATE_LIMIT");
	});

	it("rehydrates thinking blocks from stored data", () => {
		render(
			<ChatMessage
				role="assistant"
				content="Answer"
				thinking="I considered options"
				toolTrace={[]}
				attachments={[]}
			/>,
		);
		expect(screen.getByText(/considered options/i)).toBeTruthy();
	});

	it("renders download link for create_file attachment", () => {
		render(
			<ChatMessage
				role="assistant"
				content="Created your file."
				thinking={null}
				toolTrace={[]}
				attachments={[
					{
						id: 42,
						messageId: 99,
						filename: "notes.md",
						format: "md",
					},
				]}
			/>,
		);
		const link = screen.getByRole("button", { name: /notes\.md/i });
		expect(link).toBeTruthy();
	});

	it("uses brief bubble surfaces for user and assistant", () => {
		const { container } = render(
			<>
				<ChatMessage
					role="user"
					content="Hi"
					thinking={null}
					toolTrace={[]}
					attachments={[]}
				/>
				<ChatMessage
					role="assistant"
					content="Hello"
					thinking={null}
					toolTrace={[]}
					attachments={[]}
				/>
			</>,
		);
		const user = container.querySelector('[data-role="user"] > div');
		const assistant = container.querySelector('[data-role="assistant"] > div');
		expect(user?.className).toContain("bg-primary-600");
		expect(user?.className).toContain("rounded-br-sm");
		expect(user?.className).toContain("shadow-sm");
		expect(assistant?.className).toContain("bg-white");
		expect(assistant?.className).toContain("rounded-tl-sm");
		expect(assistant?.className).toContain("shadow-sm");
		expect(assistant?.className).not.toContain("bg-neutral-50");
	});

	it("uses the secondary atom for error retry and attachments", () => {
		const onRetry = vi.fn();
		render(
			<>
				<ChatMessage
					role="error"
					content="Failed"
					thinking={null}
					toolTrace={[]}
					attachments={[]}
					onRetry={onRetry}
				/>
				<ChatMessage
					role="assistant"
					content="File"
					thinking={null}
					toolTrace={[]}
					attachments={[{ id: 9, filename: "report.md" } as never]}
				/>
			</>,
		);
		const retry = screen.getByRole("button", { name: "Retry" });
		expect(retry.className).toContain("border-neutral-200");
		expect(retry.className).toContain("bg-white");
		fireEvent.click(retry);
		expect(onRetry).toHaveBeenCalledTimes(1);
		const chip = screen.getByRole("button", { name: /report\.md/ });
		expect(chip.className).toContain("rounded-full");
		expect(chip.className).not.toContain("bg-neutral-50");
		expect(chip.getAttribute("title")).toBe("report.md");
	});

	it("keeps ordered-list numbering and renders one pre per fenced block", () => {
		const { container } = render(
			<ChatMessage
				role="assistant"
				content={"3. Third\n4. Fourth\n\n```ts\nconst x = 1;\n```"}
				thinking={null}
				toolTrace={[]}
				attachments={[]}
			/>,
		);
		expect(container.querySelector("ol")?.getAttribute("start")).toBe("3");
		expect(container.querySelectorAll("pre")).toHaveLength(1);
	});
});
