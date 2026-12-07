import { CheckCircle, ChevronDown, ChevronRight, XCircle } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import AgentEventEntry from "./AgentEventEntry";
import type { AgentEvent } from "./agentTypes";

// Collapsible execution telemetry shown in the agent chat transcript.

interface AgentExecutionLogProps {
	isRunning: boolean;
	isDone: boolean;
	isFailed: boolean;
	isStreaming: boolean;
	logEvents: AgentEvent[];
	tokenCount: number;
	isLogExpanded: boolean;
	setIsLogExpanded: Dispatch<SetStateAction<boolean>>;
	logEndRef: React.RefObject<HTMLDivElement>;
}

export default function AgentExecutionLog({
	isRunning,
	isDone,
	isFailed,
	isStreaming,
	logEvents,
	tokenCount,
	isLogExpanded,
	setIsLogExpanded,
	logEndRef,
}: AgentExecutionLogProps) {
	return (
		<div className="rounded-lg border border-neutral-200 bg-white shadow-sm">
			<button
				type="button"
				onClick={() => setIsLogExpanded((prev) => !prev)}
				className="flex w-full items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-neutral-600 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				aria-expanded={isLogExpanded}
			>
				{isLogExpanded ? (
					<ChevronDown size={14} aria-hidden />
				) : (
					<ChevronRight size={14} aria-hidden />
				)}
				Execution Log
				{isRunning && !isLogExpanded && (
					<span className="ml-auto text-info-900">Running…</span>
				)}
			</button>
			{isLogExpanded && (
				<div className="space-y-2 border-t border-neutral-200 p-3">
					{isRunning && (
						<p className="text-xs text-info-900">
							Running... {tokenCount > 0 && `(${tokenCount} tokens received)`}
						</p>
					)}
					{logEvents.map((event, i) => (
						<AgentEventEntry key={i} event={event} />
					))}
					{isStreaming && (
						<div className="flex items-center gap-1.5 text-xs text-neutral-600">
							<span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-primary-600" />
							Streaming...
						</div>
					)}
					{isDone && (
						<div className="flex items-center gap-1.5 text-sm text-success-900">
							<CheckCircle size={16} aria-hidden />
							Execution complete
						</div>
					)}
					{isFailed && (
						<div className="flex items-center gap-1.5 text-sm text-error-900">
							<XCircle size={16} aria-hidden />
							Execution failed
						</div>
					)}
					<div ref={logEndRef} />
				</div>
			)}
		</div>
	);
}
