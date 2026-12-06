import { useState } from "react";
import { useBoard } from "../features/board";
import { ticketIntakeInputClass } from "./inputClass";
import { PreviewScreen } from "./PreviewScreen";
import { useTicketIntakeChat } from "./useTicketIntakeChat";
import { useWorkspace } from "./WorkspaceContext";

interface ChatPanelProps {
	onClose: () => void;
	chat?: ReturnType<typeof useTicketIntakeChat>;
}

export function ChatPanel({ onClose, chat: chatOverride }: ChatPanelProps) {
	const { activeWorkspaceId } = useWorkspace();
	const { ticketIntakeEvents } = useBoard();
	const internalChat = useTicketIntakeChat({
		workspaceId: activeWorkspaceId,
		variant: "global",
		ticketIntakeEvents,
	});
	const chat = chatOverride ?? internalChat;

	const {
		messages,
		sendMessage,
		previewReady,
		draft,
		confirm,
		submitState,
		resubmit,
		isSending,
		chatSendBlocked,
		sendError,
	} = chat;

	const [input, setInput] = useState("");

	const handleSend = async () => {
		const trimmed = input.trim();
		if (!trimmed || chatSendBlocked || isSending) return;
		setInput("");
		await sendMessage(trimmed);
	};

	if (previewReady && draft) {
		return (
			<div className="flex min-h-0 flex-1 flex-col overflow-auto p-4">
				<PreviewScreen
					draft={draft}
					onConfirm={(edited) => {
						void confirm(edited);
					}}
					onResubmit={resubmit}
					submitState={submitState}
				/>
			</div>
		);
	}

	const sendDisabled = !input.trim() || chatSendBlocked || isSending;

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="min-h-0 flex-1 space-y-3 overflow-auto p-4">
				{messages.map((message, index) => (
					<div
						key={`${message.role}-${index}`}
						className={
							message.role === "user"
								? "ml-8 rounded-lg bg-primary-100 px-3 py-2 text-sm text-neutral-900"
								: "mr-8 rounded-lg bg-neutral-100 px-3 py-2 text-sm text-neutral-800"
						}
					>
						{message.content}
					</div>
				))}
				{isSending && (
					<p className="mr-8 text-sm text-neutral-500">Thinking…</p>
				)}
			</div>
			<div className="border-t border-neutral-200 p-4">
				{sendError && (
					<p className="mb-2 text-sm text-error-900">{sendError}</p>
				)}
				{chatSendBlocked && !sendError && (
					<p className="mb-2 text-sm text-neutral-600">
						Please wait a moment before sending another message.
					</p>
				)}
				<label htmlFor="ticket-intake-input" className="sr-only">
					Your message
				</label>
				<textarea
					id="ticket-intake-input"
					rows={3}
					value={input}
					onChange={(event) => setInput(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === "Enter" && !event.shiftKey) {
							event.preventDefault();
							void handleSend();
						}
					}}
					placeholder="Describe the issue..."
					className={ticketIntakeInputClass}
				/>
				<div className="mt-2 flex justify-end gap-2">
					<button
						type="button"
						onClick={onClose}
						className="rounded-full px-3 py-2 text-sm text-neutral-600 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					>
						Cancel
					</button>
					<button
						type="button"
						onClick={() => void handleSend()}
						disabled={sendDisabled}
						className="bg-ink px-3 py-2 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed"
					>
						Send
					</button>
				</div>
			</div>
		</div>
	);
}
