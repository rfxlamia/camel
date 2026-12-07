import { Send } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { inputBaseClass, inputOkClass } from "../../shared/atomClasses";

// Message input docked at the bottom of the agent chat panel.

interface AgentChatInputProps {
	hasBoard: boolean;
	isRunning: boolean;
	pendingRegenerate: boolean;
	canFollowUp: boolean;
	input: string;
	setInput: Dispatch<SetStateAction<string>>;
	inputDisabled: boolean;
	sendDisabled: boolean;
	onSend: () => void;
}

export default function AgentChatInput({
	hasBoard,
	isRunning,
	pendingRegenerate,
	canFollowUp,
	input,
	setInput,
	inputDisabled,
	sendDisabled,
	onSend,
}: AgentChatInputProps) {
	return (
		<div className="p-3">
			<form
				onSubmit={(e) => {
					e.preventDefault();
					if (!sendDisabled) void onSend();
				}}
				className="flex gap-2"
			>
				<input
					type="text"
					value={input}
					onChange={(e) => setInput(e.target.value)}
					placeholder={
						!hasBoard
							? "Describe what you want to research..."
							: isRunning
								? "Execution in progress..."
								: pendingRegenerate
									? "Waiting for confirmation..."
									: canFollowUp
										? "Follow up about this board..."
										: "Refine the board..."
					}
					disabled={inputDisabled}
					className={`flex-1 px-3 py-2 text-sm ${inputBaseClass} ${inputOkClass}`}
				/>
				<button
					type="submit"
					disabled={sendDisabled}
					aria-label="Send"
					className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink text-white shadow-sm transition-[background-color,box-shadow] hover:bg-neutral-900 hover:shadow-md motion-reduce:transition-none disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					<Send size={16} aria-hidden />
				</button>
			</form>
		</div>
	);
}
