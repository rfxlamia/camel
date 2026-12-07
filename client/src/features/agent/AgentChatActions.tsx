import { Play, RefreshCw, XCircle } from "lucide-react";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";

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
				<div className="animate-rise-in border-b border-neutral-200 bg-primary-100 px-3 py-3">
					<p className="mb-2 text-sm text-primary-900">
						Looks good? Approve to start the run.
					</p>
					<button
						type="button"
						onClick={onApprove}
						disabled={busy}
						className={`w-full ${buttonPrimaryClass}`}
					>
						<Play size={15} aria-hidden />
						{busy ? "Approving..." : "Approve & run"}
					</button>
				</div>
			)}

			{showRegenerate && (
				<div className="animate-rise-in border-b border-neutral-200 bg-warning-100 px-3 py-3">
					<p className="mb-2 text-sm text-warning-900">
						That looks like a new topic. Regenerate the board?
					</p>
					<div className="flex gap-2">
						<button
							type="button"
							onClick={() => void onConfirmRegenerate()}
							disabled={busy}
							className={`flex-1 ${buttonPrimaryClass}`}
						>
							Yes, Regenerate
						</button>
						<button
							type="button"
							onClick={() => void onCancelRegenerate()}
							disabled={busy}
							className={`flex-1 ${buttonSecondaryClass}`}
						>
							Cancel
						</button>
					</div>
				</div>
			)}

			{showRetry && (
				<div className="animate-rise-in border-b border-neutral-200 bg-error-100 px-3 py-3">
					<p className="mb-2 flex items-center gap-1.5 text-sm text-error-900">
						<XCircle size={15} aria-hidden />
						Execution failed.
					</p>
					<button
						type="button"
						onClick={onRetryExecution}
						disabled={busy}
						className={`w-full ${buttonPrimaryClass}`}
					>
						<RefreshCw size={14} aria-hidden />
						{busy ? "Retrying..." : "Retry execution"}
					</button>
				</div>
			)}
		</>
	);
}
