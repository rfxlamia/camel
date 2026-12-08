import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from "react";
import { ApiError } from "./apiRequest";
import { type CardEditor, cardEditingApi } from "./cardEditingApi";
import { CardEditingContext as Context } from "./cardEditingContext";
import { useWorkspace } from "./WorkspaceContext";

export function CardEditingProvider({ children }: { children: ReactNode }) {
	const { activeWorkspaceId, user } = useWorkspace();
	const selfId = user?.id ?? 0,
		scope = `${selfId}:${activeWorkspaceId}`;
	const [snapshot, setSnapshot] = useState<{
		scope: string;
		editors: CardEditor[];
	}>({ scope, editors: [] });
	// Reset during render so a previous user/workspace can never paint its editors.
	if (snapshot.scope !== scope) setSnapshot({ scope, editors: [] });
	useEffect(() => {
		if (activeWorkspaceId === null || !selfId) return;
		let active = true,
			inFlight = false;
		const controller = new AbortController();
		const refresh = async () => {
			// Expiry is independent of the network response and runs even if GET hangs.
			setSnapshot((previous) => {
				if (previous.scope !== scope) return previous;
				const live = previous.editors.filter(
					(row) => Date.parse(row.expiresAt) > Date.now(),
				);
				return live.length === previous.editors.length
					? previous
					: { scope, editors: live };
			});
			if (inFlight) return;
			inFlight = true;
			try {
				const rows = await cardEditingApi.get(
					activeWorkspaceId,
					controller.signal,
				);
				if (active)
					setSnapshot({
						scope,
						editors: rows.filter(
							(row) => Date.parse(row.expiresAt) > Date.now(),
						),
					});
			} catch (error) {
				if (
					active &&
					error instanceof ApiError &&
					[401, 403, 404].includes(error.status)
				)
					setSnapshot({ scope, editors: [] });
			} finally {
				inFlight = false;
			}
		};
		void refresh();
		const timer = setInterval(() => void refresh(), 3000);
		return () => {
			active = false;
			controller.abort();
			clearInterval(timer);
		};
	}, [activeWorkspaceId, selfId, scope]);
	const write = useCallback(
		async (cardId: number, sessionId: string, editing: boolean) => {
			if (activeWorkspaceId !== null && selfId)
				await cardEditingApi.set(activeWorkspaceId, cardId, sessionId, editing);
		},
		[activeWorkspaceId, selfId],
	);
	const value = useMemo(
		() => ({
			scope,
			workspaceId: activeWorkspaceId,
			selfId,
			editors: snapshot.scope === scope ? snapshot.editors : [],
			write,
		}),
		[scope, activeWorkspaceId, selfId, snapshot, write],
	);
	return <Context.Provider value={value}>{children}</Context.Provider>;
}
