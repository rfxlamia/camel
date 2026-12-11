import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddCardDetailPopoverShell } from "./AddCardDetailPopoverShell";

function renderShell(showDone?: boolean, body = <p>Body</p>) {
	const onClose = vi.fn();
	const anchorRef = createRef<HTMLButtonElement>();
	render(
		<>
			<button ref={anchorRef} type="button">
				Anchor
			</button>
			<AddCardDetailPopoverShell
				open
				anchorRef={anchorRef}
				title="Priority"
				fallbackHeight={200}
				onClose={onClose}
				showDone={showDone}
			>
				{body}
			</AddCardDetailPopoverShell>
		</>,
	);
	return { onClose };
}

describe("AddCardDetailPopoverShell", () => {
	afterEach(() => cleanup());

	it("shows a Done button by default", () => {
		const { onClose } = renderShell();
		fireEvent.click(screen.getByRole("button", { name: "Done" }));
		expect(onClose).toHaveBeenCalledWith("done");
	});

	it("hides Done when asked while X and Cmd+Enter still finish", () => {
		const { onClose } = renderShell(false);
		expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Close priority" }));
		expect(onClose).toHaveBeenLastCalledWith("done");
		fireEvent.keyDown(screen.getByText("Body"), {
			key: "Enter",
			metaKey: true,
		});
		expect(onClose).toHaveBeenCalledTimes(2);
		expect(onClose).toHaveBeenLastCalledWith("done");
	});

	it("leaves a Cmd+Enter a child already handled alone", () => {
		const { onClose } = renderShell(
			false,
			<textarea
				aria-label="Draft"
				onKeyDown={(event) => event.preventDefault()}
			/>,
		);
		fireEvent.keyDown(screen.getByLabelText("Draft"), {
			key: "Enter",
			metaKey: true,
		});
		expect(onClose).not.toHaveBeenCalled();
	});
});
