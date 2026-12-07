import { Play, RefreshCw, XCircle } from "lucide-react";

// The contextual primary action docked above the agent composer. At most one
// shows at a time.

interface AgentChatActionsProps {
	showApprove: boolean;
	showRegenerate: boolean;
	showRetry: boolean;
	busy: boolean;
	onApprove: () => void;
	onRetryExecution: () => void;
	onConfirmRegenerate: () => void;
	onCancelRegenerate: () => void;
}

export default function AgentChatActions({
	showApprove,
	showRegenerate,
	showRetry,
	busy,
	onApprove,
	onRetryExecution,
	onConfirmRegenerate,
	onCancelRegenerate,
}: AgentChatActionsProps) {
	return (
		<>
			{showApprove && (
				<div className="animate-rise-in border-b border-neutral-200 bg-primary-100/60 px-3 py-3">
					<p className="mb-2 text-sm text-primary-900">
						Looks good? Approve to start the run.
					</p>
					<button
						type="button"
						onClick={onApprove}
						disabled={busy}
						className="flex w-full items-center justify-center gap-1.5 bg-ink px-4 py-2 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed"
					>
						<Play size={15} aria-hidden />
						{busy ? "Approving..." : "Approve & run"}
					</button>
				</div>
			)}

			{showRegenerate && (
				<div className="animate-rise-in border-b border-neutral-200 bg-warning-100/60 px-3 py-3">
					<p className="mb-2 text-sm text-warning-900">
						That looks like a new topic. Regenerate the board?
					</p>
					<div className="flex gap-2">
						<button
							type="button"
							onClick={() => void onConfirmRegenerate()}
							disabled={busy}
							className="flex-1 bg-ink px-3 py-1.5 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed"
						>
							Yes, Regenerate
						</button>
						<button
							type="button"
							onClick={() => void onCancelRegenerate()}
							disabled={busy}
							className="flex-1 rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
						>
							Cancel
						</button>
					</div>
				</div>
			)}

			{showRetry && (
				<div className="animate-rise-in border-b border-neutral-200 bg-error-100/60 px-3 py-3">
					<p className="mb-2 flex items-center gap-1.5 text-sm text-error-900">
						<XCircle size={15} aria-hidden />
						Execution failed.
					</p>
					<button
						type="button"
						onClick={onRetryExecution}
						disabled={busy}
						className="flex w-full items-center justify-center gap-1.5 bg-ink px-3 py-1.5 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed"
					>
						<RefreshCw size={14} aria-hidden />
						{busy ? "Retrying..." : "Retry execution"}
					</button>
				</div>
			)}
		</>
	);
}
