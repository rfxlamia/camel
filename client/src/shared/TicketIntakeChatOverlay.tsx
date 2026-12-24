import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { ChatPanel } from "./TicketIntakeChatPanel";
import type { useTicketIntakeChat } from "./useTicketIntakeChat";

type TicketIntakeChat = ReturnType<typeof useTicketIntakeChat>;

interface TicketIntakeChatOverlayProps {
	chat: TicketIntakeChat;
	onClose: () => void;
	ariaLabel?: string;
}

export function TicketIntakeChatOverlay({
	chat,
	onClose,
	ariaLabel = "Report issue chat",
}: TicketIntakeChatOverlayProps) {
	const { panelOpen } = chat;
	const overlayRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!panelOpen) return;
		// On document: opening the chat leaves focus on the button behind it.
		// preventDefault keeps the card panel under the chat open.
		const onEscape = (e: KeyboardEvent) => {
			if (e.key !== "Escape" || e.defaultPrevented) return;
			// An automatic error chat can open over this one. The last overlay in
			// the DOM is the one on top; leave the key to it.
			const overlays = document.querySelectorAll("[data-ticket-intake-chat]");
			if (overlays[overlays.length - 1] !== overlayRef.current) return;
			e.preventDefault();
			onClose();
		};
		document.addEventListener("keydown", onEscape);
		return () => document.removeEventListener("keydown", onEscape);
	}, [panelOpen, onClose]);

	if (!panelOpen) return null;

	return (
		<div
			ref={overlayRef}
			data-ticket-intake-chat
			className="fixed inset-0 z-[9999] flex items-end justify-end p-4 sm:items-center sm:justify-center sm:p-6"
			role="dialog"
			aria-label={ariaLabel}
		>
			<button
				type="button"
				aria-label="Close chat overlay"
				className="absolute inset-0 bg-neutral-900/30"
				onClick={onClose}
			/>
			<div className="relative z-10 flex h-[min(32rem,calc(100vh-2rem))] w-full max-w-md flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-lg">
				<div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
					<h2 className="text-sm font-medium text-neutral-900">Report issue</h2>
					<button
						type="button"
						aria-label="Close chat"
						onClick={onClose}
						className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					>
						<X size={16} aria-hidden />
					</button>
				</div>
				<ChatPanel chat={chat} onClose={onClose} />
			</div>
		</div>
	);
}
