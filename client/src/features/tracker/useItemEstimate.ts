import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { ItemEstimate, WorkItem } from "./trackerTypes";

/** The parts of an API error that decide what to do next. */
export function refusalOf(error: unknown) {
	const { status, code, message } = error as {
		status?: unknown;
		code?: unknown;
		message?: unknown;
	};
	const refused = typeof status === "number" && status >= 400 && status < 500;
	return refused ? { status, code, message: String(message) } : null;
}

type Loaded =
	| { kind: "ready"; estimate: ItemEstimate }
	/** The item has no estimate, or its project stopped using them. */
	| { kind: "none" }
	| { kind: "failed" };

/**
 * One item's estimate. It loads again whenever the page replaces `item`, which
 * it does for every live event about the item and after a reconnect, and when
 * `revision` changes.
 */
export function useItemEstimate(
	workspaceId: number,
	item: WorkItem,
	revision: number,
) {
	const { key } = item;
	const owner = `${workspaceId}:${item.id}`;
	const [state, setState] = useState<{ owner: string; loaded: Loaded }>();
	/** Only the newest load or write may show its answer. */
	const newest = useRef(0);

	const reload = useCallback(async (): Promise<ItemEstimate | null> => {
		const request = ++newest.current;
		const show = (next: (now: Loaded | undefined) => Loaded) => {
			if (request !== newest.current) return;
			setState((now) => ({
				owner,
				loaded: next(now?.owner === owner ? now.loaded : undefined),
			}));
		};
		try {
			const estimate = await api.getItemEstimate(workspaceId, key);
			show(() => ({ kind: "ready", estimate }));
			return estimate;
		} catch (error) {
			const refusal = refusalOf(error);
			const none = refusal?.status === 404 || refusal?.code === "estimates_off";
			show((now) =>
				none
					? { kind: "none" }
					: now?.kind === "ready"
						? now
						: { kind: "failed" },
			);
			return null;
		}
	}, [workspaceId, key, owner]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a replaced item may have a new estimate
	useEffect(() => {
		void reload();
		return () => {
			newest.current++;
		};
	}, [reload, item, revision]);

	/**
	 * Shows a write's reply at once. Two writes can be answered in the wrong
	 * order, so a load follows.
	 */
	const applyWritten = (estimate: ItemEstimate) => {
		newest.current++;
		setState({ owner, loaded: { kind: "ready", estimate } });
		void reload();
	};

	return {
		loaded: state?.owner === owner ? state.loaded : undefined,
		reload,
		applyWritten,
	};
}
