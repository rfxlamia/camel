import { useEffect, useState } from "react";
import { type SearchResult, searchApi } from "./searchApi";

const EMPTY: SearchResult[] = [];
export function useSearchResults(
	open: boolean,
	workspaceId: number | null,
	query: string,
) {
	const term = query.trim(),
		key = `${workspaceId}:${term}`;
	const [state, setState] = useState<{
		key: string;
		rows: SearchResult[];
		status: "loading" | "ready" | "error";
	}>({ key: "", rows: [], status: "ready" });
	useEffect(() => {
		if (!open || workspaceId == null || !term) return;
		const controller = new AbortController();
		let active = true;
		setState({ key, rows: [], status: "loading" });
		const timer = setTimeout(() => {
			void searchApi
				.search(workspaceId, term, controller.signal)
				.then((rows) => {
					if (active) setState({ key, rows, status: "ready" });
				})
				.catch(() => {
					if (active) setState({ key, rows: [], status: "error" });
				});
		}, 150);
		return () => {
			active = false;
			clearTimeout(timer);
			controller.abort();
		};
	}, [open, workspaceId, term, key]);
	if (!open || workspaceId == null || !term)
		return { rows: EMPTY, loading: false, error: false };
	if (state.key !== key) return { rows: EMPTY, loading: true, error: false };
	return {
		rows: state.rows,
		loading: state.status === "loading",
		error: state.status === "error",
	};
}
