import { useMemo, useState } from "react";
import {
	type BoardCardFilters,
	cardMatchesBoardFilters,
	dueThisWeekWindow,
	EMPTY_BOARD_FILTERS,
	hasActiveBoardFilters,
} from "./boardCardFilters";
import { useWorkspaceToday } from "./useWorkspaceToday";

/** The Board's filters and the test they make; no test without a filter. */
export function useBoardFilterState(
	workspaceId: number | null,
	timezone: string | null | undefined,
) {
	// Filter ids belong to one workspace, so another workspace starts unfiltered.
	const [state, setState] = useState({
		workspaceId,
		filters: EMPTY_BOARD_FILTERS,
	});
	const filters =
		state.workspaceId === workspaceId ? state.filters : EMPTY_BOARD_FILTERS;
	const setFilters = (next: BoardCardFilters) =>
		setState({ workspaceId, filters: next });
	const today = useWorkspaceToday(timezone, filters.dueThisWeek);
	const cardFilter = useMemo(() => {
		if (!hasActiveBoardFilters(filters)) return undefined;
		const week =
			today === null ? null : dueThisWeekWindow(new Date(), timezone);
		return (card: Parameters<typeof cardMatchesBoardFilters>[0]) =>
			cardMatchesBoardFilters(card, filters, week);
	}, [filters, timezone, today]);
	return { filters, setFilters, cardFilter };
}
