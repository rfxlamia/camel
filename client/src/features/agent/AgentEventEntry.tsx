import { CheckCircle, XCircle } from "lucide-react";
import type { AgentEvent } from "./agentTypes";

// One line of the agent execution log.
export default function AgentEventEntry({ event }: { event: AgentEvent }) {
	switch (event.type) {
		case "agent.card.started":
			return (
				<p className="text-sm text-neutral-700">
					<span className="font-medium">Started</span>{" "}
					{event.columnSlug ?? "card"}
				</p>
			);
		case "agent.card.token":
			return (
				<p className="text-xs text-neutral-500 font-mono break-all">
					{event.token}
				</p>
			);
		case "agent.card.done":
			return (
				<p className="text-sm text-success-900">
					<CheckCircle size={14} className="inline mr-1" aria-hidden />
					{event.columnSlug ?? "Card"} complete
				</p>
			);
		case "agent.card.failed": {
			const failureText = event.error ?? event.reason;
			return (
				<p className="text-sm text-error-900">
					<XCircle size={14} className="inline mr-1" aria-hidden />
					{event.columnSlug ?? "Card"} failed
					{failureText ? `: ${failureText}` : ""}
				</p>
			);
		}
		default:
			return <p className="text-xs text-neutral-500">{event.type}</p>;
	}
}
