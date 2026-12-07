import { MessagesSquare } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { QueueState } from "../../shared/agentQueue";
import type { AgentArtifact, AgentBoard, AgentEvent } from "../../types";
import AgentChatActions from "./AgentChatActions";
import AgentChatInput from "./AgentChatInput";
import AgentExecutionLog from "./AgentExecutionLog";
import ArtifactCard from "./ArtifactCard";
import { chatMarkdownComponents } from "./agentChatMarkdown";
import type { FollowUpMessage } from "./agentFollowUp";

// ---- Component ----

interface AgentChatPanelProps {
	board: AgentBoard | null;
	creating: boolean;
	lastIntent: string | null;
	followUpMessages: FollowUpMessage[];
	streamingFollowUpText: string;
	pendingRegenerate: boolean;
	error: string | null;
	artifact: AgentArtifact | null;
	queueState: QueueState;
	input: string;
	setInput: Dispatch<SetStateAction<string>>;
	busy: boolean;
	inputDisabled: boolean;
	sendDisabled: boolean;
	isRunning: boolean;
	isPending: boolean;
	isDone: boolean;
	isFailed: boolean;
	canFollowUp: boolean;
	isStreaming: boolean;
	logEvents: AgentEvent[];
	tokenCount: number;
	isLogExpanded: boolean;
	setIsLogExpanded: Dispatch<SetStateAction<boolean>>;
	logEndRef: React.RefObject<HTMLDivElement>;
	activeWorkspaceId: number | null;
	onSend: () => void;
	onApprove: () => void;
	onRetryExecution: () => void;
	onConfirmRegenerate: () => void;
	onCancelRegenerate: () => void;
	onResetError: () => void;
	agentArtifactDownloadUrl: string;
}

export default function AgentChatPanel({
	board,
	creating,
	lastIntent,
	followUpMessages,
	streamingFollowUpText,
	pendingRegenerate,
	error,
	artifact,
	queueState,
	input,
	setInput,
	busy,
	inputDisabled,
	sendDisabled,
	isRunning,
	isPending,
	isDone,
	isFailed,
	canFollowUp,
	isStreaming,
	logEvents,
	tokenCount,
	isLogExpanded,
	setIsLogExpanded,
	logEndRef,
	activeWorkspaceId,
	onSend,
	onApprove,
	onRetryExecution,
	onConfirmRegenerate,
	onCancelRegenerate,
	onResetError,
	agentArtifactDownloadUrl,
}: AgentChatPanelProps) {
	// The single most important next action, surfaced in the docked bar so it is
	// never lost in the scrolling transcript.
	const showApprove = board != null && isPending;
	const showRegenerate = board != null && pendingRegenerate;
	const showRetry = board != null && isFailed;

	return (
		<div className="flex h-[50vh] w-full shrink-0 flex-col border-t border-neutral-200 bg-neutral-100 md:h-auto md:w-96 md:border-l md:border-t-0">
			{/* Rail header — gives the panel a clear identity */}
			<div className="flex items-center gap-2 border-b border-neutral-200 bg-white px-4 py-3">
				<MessagesSquare size={15} className="text-primary-600" aria-hidden />
				<p className="text-sm font-semibold text-neutral-800">Conversation</p>
				{isRunning && (
					<span className="ml-auto flex items-center gap-1.5 text-xs text-info-900">
						<span className="h-1.5 w-1.5 animate-pulse rounded-full bg-info-500" />
						Running
					</span>
				)}
			</div>

			{/* Transcript */}
			<div className="flex-1 overflow-y-auto p-4 space-y-3">
				{(() => {
					const userMessage = board?.originalIntent ?? lastIntent;
					if (!userMessage) {
						return (
							<p className="text-sm text-neutral-600">
								Describe what you want to build. The agent will generate a board
								structure you can review and approve.
							</p>
						);
					}
					return (
						<div className="flex justify-end">
							<div className="max-w-[80%] rounded-lg rounded-br-sm bg-primary-600 px-3 py-2 shadow-sm">
								<p className="text-sm text-white break-words">{userMessage}</p>
							</div>
						</div>
					);
				})()}

				{creating && !board && (
					<div className="flex justify-start">
						<div className="max-w-[80%] rounded-lg border border-neutral-200 bg-white px-3 py-2">
							<p className="text-xs font-medium text-neutral-500 mb-1">Agent</p>
							<div className="flex items-center gap-1.5" aria-hidden="true">
								<span className="inline-block h-2 w-2 animate-pulse rounded-full bg-primary-600" />
								<span className="inline-block h-2 w-2 animate-pulse rounded-full bg-primary-600 [animation-delay:150ms]" />
								<span className="inline-block h-2 w-2 animate-pulse rounded-full bg-primary-600 [animation-delay:300ms]" />
							</div>
							<span className="sr-only">Agent is thinking</span>
						</div>
					</div>
				)}

				{board && (
					<div className="rounded-lg rounded-tl-sm border border-neutral-200 bg-white p-3 shadow-sm">
						<p className="text-xs font-medium text-neutral-500 mb-1">Agent</p>
						<p className="text-sm text-neutral-800 whitespace-pre-wrap">
							{board.columns.length > 0
								? `Created ${board.columns.length} columns. Review the structure and approve to start execution.`
								: "Board generated. Use the chat below to refine."}
						</p>
					</div>
				)}

				{followUpMessages.map((msg, i) => (
					<div
						key={`follow-up-${i}`}
						className={
							msg.role === "user" ? "flex justify-end" : "flex justify-start"
						}
					>
						<div
							className={
								msg.role === "user"
									? "max-w-[80%] rounded-lg rounded-br-sm bg-primary-600 px-3 py-2 shadow-sm"
									: "max-w-[80%] rounded-lg rounded-tl-sm border border-neutral-200 bg-white px-3 py-2 shadow-sm"
							}
						>
							{msg.role === "assistant" && (
								<p className="text-xs font-medium text-neutral-500 mb-1">
									Agent
								</p>
							)}
							{msg.role === "user" ? (
								<p className="text-sm text-white break-words">{msg.content}</p>
							) : (
								<div className="text-sm text-neutral-800 break-words">
									<ReactMarkdown
										remarkPlugins={[remarkGfm]}
										components={chatMarkdownComponents}
									>
										{msg.content}
									</ReactMarkdown>
								</div>
							)}
						</div>
					</div>
				))}

				{streamingFollowUpText && (
					<div className="flex justify-start">
						<div className="max-w-[80%] rounded-lg rounded-tl-sm border border-neutral-200 bg-white px-3 py-2 shadow-sm">
							<p className="text-xs font-medium text-neutral-500 mb-1">Agent</p>
							<div className="text-sm text-neutral-800 break-words">
								<ReactMarkdown
									remarkPlugins={[remarkGfm]}
									components={chatMarkdownComponents}
								>
									{streamingFollowUpText}
								</ReactMarkdown>
							</div>
						</div>
					</div>
				)}

				{/* Error message */}
				{error && (
					<div className="rounded-lg border border-error-500/30 bg-error-100 p-3 space-y-2">
						<p className="text-sm text-error-900">{error}</p>
						{!board && (
							<button
								type="button"
								onClick={onResetError}
								className="bg-ink px-3 py-1.5 text-xs text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
							>
								Retry
							</button>
						)}
					</div>
				)}

				{/* Execution log — collapsible telemetry */}
				{board && (isRunning || isDone || isFailed) && (
					<AgentExecutionLog
						isRunning={isRunning}
						isDone={isDone}
						isFailed={isFailed}
						isStreaming={isStreaming}
						logEvents={logEvents}
						tokenCount={tokenCount}
						isLogExpanded={isLogExpanded}
						setIsLogExpanded={setIsLogExpanded}
						logEndRef={logEndRef}
					/>
				)}

				{isDone && artifact && activeWorkspaceId !== null && board && (
					<ArtifactCard
						artifact={artifact}
						downloadUrl={agentArtifactDownloadUrl}
					/>
				)}

				{/* Queue indicator */}
				{queueState.queue.length > 0 && (
					<div className="rounded-lg border border-warning-500/30 bg-warning-100/60 p-2">
						<p className="text-xs text-warning-900">
							{queueState.queue.length} message
							{queueState.queue.length !== 1 ? "s" : ""} queued
						</p>
					</div>
				)}
			</div>

			{/* Docked action + input */}
			<div className="border-t border-neutral-200 bg-neutral-100">
				{/* Contextual primary action — at most one shows at a time */}
				<AgentChatActions
					showApprove={showApprove}
					showRegenerate={showRegenerate}
					showRetry={showRetry}
					busy={busy}
					onApprove={onApprove}
					onRetryExecution={onRetryExecution}
					onConfirmRegenerate={onConfirmRegenerate}
					onCancelRegenerate={onCancelRegenerate}
				/>

				<AgentChatInput
					hasBoard={board != null}
					isRunning={isRunning}
					pendingRegenerate={pendingRegenerate}
					canFollowUp={canFollowUp}
					input={input}
					setInput={setInput}
					inputDisabled={inputDisabled}
					sendDisabled={sendDisabled}
					onSend={onSend}
				/>
			</div>
		</div>
	);
}
