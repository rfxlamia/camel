import { useEffect, useState } from "react";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { subscribeToMyWorkMutations } from "../../shared/workItemMutations";
import { useBoard } from "../board";
import { myWorkCountApi } from "./myWorkCountApi";
import type { MyWorkNudge } from "./nudgeCopy";

export interface MyWorkCountState {
	count: number | null;
	nudge: MyWorkNudge | null;
}
export const EMPTY_MY_WORK_COUNT: MyWorkCountState = {
	count: null,
	nudge: null,
};

const isCount = (n: unknown): n is number =>
	typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const isDate = (d: unknown) =>
	d === null || (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d));
/** A malformed nudge hides the card without hiding the count badge. */
function parseNudge(value: unknown): MyWorkNudge | null {
	if (typeof value !== "object" || value === null) return null;
	const n = value as Record<string, unknown>;
	return isCount(n.overdue) &&
		isCount(n.dueSoon) &&
		isDate(n.firstDue) &&
		isDate(n.lastDue)
		? (n as unknown as MyWorkNudge)
		: null;
}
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
		state: MyWorkCountState;
	}>({ scope: "", state: EMPTY_MY_WORK_COUNT });
	useEffect(() => {
		if (userId == null) return;
		let active = true,
			epoch = 0;
		let refreshTimer: ReturnType<typeof setTimeout> | undefined;
		const load = async () => {
			const request = ++epoch;
			try {
				const { count, nudge } = await myWorkCountApi.get();
				if (!isCount(count)) throw new Error("Invalid task count");
				if (active && epoch === request)
					setSnapshot({ scope, state: { count, nudge: parseNudge(nudge) } });
			} catch {
				if (active && epoch === request)
					setSnapshot({ scope, state: EMPTY_MY_WORK_COUNT });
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
	return snapshot.scope === scope ? snapshot.state : EMPTY_MY_WORK_COUNT;
}
