import { createContext, type ReactNode, useContext } from "react";
import { CountBadge } from "../../shared/CountBadge";
import {
	EMPTY_MY_WORK_COUNT,
	type MyWorkCountState,
	useMyWorkCount,
} from "./useMyWorkCount";

const CountContext = createContext<MyWorkCountState>(EMPTY_MY_WORK_COUNT);
export function MyWorkCountProvider({ children }: { children: ReactNode }) {
	const state = useMyWorkCount();
	return (
		<CountContext.Provider value={state}>{children}</CountContext.Provider>
	);
}
/** The shared count and due-soon nudge, refreshed with the My Work badge. */
export function useMyWorkNudge(): MyWorkCountState {
	return useContext(CountContext);
}
export function MyWorkCountBadge() {
	const { count } = useContext(CountContext);
	if (count === null) return null;
	return (
		<CountBadge
			count={count}
			label={`${count} active ${count === 1 ? "task" : "tasks"} assigned to you`}
		/>
	);
}
