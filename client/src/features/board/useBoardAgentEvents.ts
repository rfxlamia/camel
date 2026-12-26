// The live agent and ticket intake events of the active workspace.
import { useCallback, useEffect, useRef, useState } from "react";
import type { TicketIntakeResultEvent } from "../../shared/useTicketIntakeChat";
import { shouldClearOnWorkspaceChange } from "../../shared/workspaceReset";
import type { AgentEvent } from "../../types";

export function useBoardAgentEvents(activeWorkspaceId: number | null) {
	const [agentEvents, setAgentEvents] = useState<AgentEvent[]>([]);
	const [ticketIntakeEvents, setTicketIntakeEvents] = useState<
		TicketIntakeResultEvent[]
	>([]);
	const prevWorkspaceIdRef = useRef<number | null>(null);

	// Clear stale live agent events when switching workspaces (EC3).
	useEffect(() => {
		if (
			shouldClearOnWorkspaceChange(
				prevWorkspaceIdRef.current,
				activeWorkspaceId,
			)
		) {
			setAgentEvents([]);
			setTicketIntakeEvents([]);
		}
		prevWorkspaceIdRef.current = activeWorkspaceId;
	}, [activeWorkspaceId]);

	const clearAgentEvents = useCallback(() => setAgentEvents([]), []);

	const clearFollowUpAgentEvents = useCallback(
		() =>
			setAgentEvents((prev) =>
				prev.filter((e) => e.columnSlug !== "__notfirst__"),
			),
		[],
	);

	return {
		agentEvents,
		setAgentEvents,
		ticketIntakeEvents,
		setTicketIntakeEvents,
		clearAgentEvents,
		clearFollowUpAgentEvents,
	};
}
