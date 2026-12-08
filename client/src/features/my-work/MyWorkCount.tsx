import { createContext, type ReactNode, useContext } from "react";
import { useMyWorkCount } from "./useMyWorkCount";

const CountContext = createContext<number | null>(null);
export function MyWorkCountProvider({ children }: { children: ReactNode }) {
	const count = useMyWorkCount();
	return (
		<CountContext.Provider value={count}>{children}</CountContext.Provider>
	);
}
export function MyWorkCountBadge() {
	const count = useContext(CountContext);
	if (count === null) return null;
	return (
		<span
			aria-label={`${count} active ${count === 1 ? "task" : "tasks"} assigned to you`}
			className="ml-auto rounded-full bg-white px-2 py-0.5 text-xs font-semibold tabular-nums text-neutral-700"
		>
			{count}
		</span>
	);
}
