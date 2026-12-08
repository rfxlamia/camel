import { useEffect, useState } from "react";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { subscribeToMyWorkMutations } from "../../shared/workItemMutations";
import { useBoard } from "../board";
import { myWorkCountApi } from "./myWorkCountApi";
export function useMyWorkCount() {
	const { user, workspaces = [] } = useWorkspace();
	const { subscribeCardEvents, subscribeTrackerEvents, connectionRevision } =
		useBoard();
	const userId = user?.id;
	const scope = `${userId}:${workspaces
		.map((w) => w.id)
		.sort((a, b) => a - b)
		.join(",")}:${connectionRevision}`;
	const [snapshot, setSnapshot] = useState<{
		scope: string;
		count: number | null;
	}>({ scope: "", count: null });
	useEffect(() => {
		if (userId == null) return;
		let active = true,
			epoch = 0;
		let refreshTimer: ReturnType<typeof setTimeout> | undefined;
		const load = async () => {
			const request = ++epoch;
			try {
				const { count } = await myWorkCountApi.get();
				if (!Number.isSafeInteger(count) || count < 0)
					throw new Error("Invalid task count");
				if (active && epoch === request) setSnapshot({ scope, count });
			} catch {
				if (active && epoch === request) setSnapshot({ scope, count: null });
			}
		};
		// A fixed window never lets a continuous event stream postpone a refresh.
		const schedule = () => {
			if (refreshTimer !== undefined) return;
			refreshTimer = setTimeout(() => {
				refreshTimer = undefined;
				void load();
			}, 150);
		};
		const event = ({ type }: { type: string }) => {
			if (
				type.startsWith("card.") ||
				type.startsWith("tracker.") ||
				type.startsWith("membership.")
			)
				schedule();
		};
		const unsubscribeCard = subscribeCardEvents(event),
			unsubscribeTracker = subscribeTrackerEvents(event);
		const unsubscribeMutation = subscribeToMyWorkMutations(schedule);
		const focus = () => void load();
		window.addEventListener("focus", focus);
		const interval = setInterval(() => void load(), 15000);
		void load();
		return () => {
			active = false;
			epoch++;
			clearTimeout(refreshTimer);
			clearInterval(interval);
			unsubscribeCard();
			unsubscribeTracker();
			unsubscribeMutation();
			window.removeEventListener("focus", focus);
		};
	}, [scope, userId, subscribeCardEvents, subscribeTrackerEvents]);
	return snapshot.scope === scope ? snapshot.count : null;
}
