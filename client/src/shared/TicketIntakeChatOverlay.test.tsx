import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("./TicketIntakeChatPanel", () => ({ ChatPanel: () => null }));

import { TicketIntakeChatOverlay } from "./TicketIntakeChatOverlay";

type Chat = Parameters<typeof TicketIntakeChatOverlay>[0]["chat"];

afterEach(cleanup);

function renderOverlay(panelOpen: boolean) {
	const onClose = vi.fn();
	render(
		<TicketIntakeChatOverlay chat={{ panelOpen } as Chat} onClose={onClose} />,
	);
	return onClose;
}

it("closes on Escape and marks the key as handled", () => {
	const onClose = renderOverlay(true);
	// fireEvent returns false once a handler called preventDefault.
	expect(fireEvent.keyDown(document.body, { key: "Escape" })).toBe(false);
	expect(onClose).toHaveBeenCalledOnce();
});

it("leaves Escape alone while it is closed", () => {
	const onClose = renderOverlay(false);
	expect(fireEvent.keyDown(document.body, { key: "Escape" })).toBe(true);
	expect(onClose).not.toHaveBeenCalled();
});

it("skips an Escape that a layer above already handled", () => {
	const onClose = renderOverlay(true);
	const take = (event: Event) => event.preventDefault();
	document.body.addEventListener("keydown", take);
	fireEvent.keyDown(document.body, { key: "Escape" });
	document.body.removeEventListener("keydown", take);
	expect(onClose).not.toHaveBeenCalled();
});

it("closes the chat on top first when a second one opens over it", () => {
	// An automatic error chat mounts after, and paints over, an open chat.
	const under = renderOverlay(true);
	const top = renderOverlay(true);
	fireEvent.keyDown(document.body, { key: "Escape" });
	expect(top).toHaveBeenCalledOnce();
	expect(under).not.toHaveBeenCalled();
});
