import { useEffect, useState } from "react";
import type { MyWorkItem } from "../../shared/myWorkTypes";
import MyWorkSummary from "./MyWorkSummary";
import { staleAttributes } from "./myWorkStale";

/**
 * Keeps the summary mounted so leaving the Active scope collapses it instead
 * of yanking the list upward. Grid rows animate 1fr↔0fr (a bounded layout
 * animation: one ~170px block, 180ms); the last items stay rendered while it
 * closes.
 */
export default function MyWorkSummaryCollapse({
	items,
}: {
	items: MyWorkItem[] | null | undefined;
}) {
	const [lastItems, setLastItems] = useState<MyWorkItem[] | null>(null);
	useEffect(() => {
		if (items) setLastItems(items);
	}, [items]);
	const open = Boolean(items);
	const shown = items ?? lastItems;
	return (
		<div
			data-testid="my-work-summary-collapse"
			data-open={open ? "true" : "false"}
			className={`grid transition-[grid-template-rows,opacity] duration-[180ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${
				open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
			}`}
			{...staleAttributes(!open)}
		>
			<div className="min-h-0 overflow-hidden">
				<div className="pt-4">{shown && <MyWorkSummary items={shown} />}</div>
			</div>
		</div>
	);
}
