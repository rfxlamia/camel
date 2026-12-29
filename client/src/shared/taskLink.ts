import { useCallback, useEffect, useRef } from "react";
import { type Location, useLocation, useNavigate } from "react-router";

const TASK = "task";
/**
 * Kept in the history entry: the page below is one step back. That is the page
 * without the task, or the Board below a card's panel (#630).
 */
const OVER_PAGE = "taskOverPage";

/** A task's address: its drawer over the Board. `useTaskLink` keeps the page. */
export const taskPath = (key: string, hash = "") =>
	`/board?${new URLSearchParams({ [TASK]: key })}${hash}`;

/** The task whose drawer a page's `search` opens. */
export const openTaskKey = (search: string) =>
	new URLSearchParams(search).get(TASK) || null;

/** `search` with another task's drawer, or with none. */
export function searchWithTask(search: string, key: string | null) {
	const params = new URLSearchParams(search);
	if (key === null) params.delete(TASK);
	else params.set(TASK, key);
	return params.size > 0 ? `?${params}` : "";
}

export const isOverPage = (state: unknown) =>
	typeof state === "object" && state !== null && OVER_PAGE in state;

function linkFrom({ pathname, search, state }: Location, href: string) {
	const url = new URL(href, window.location.origin);
	const key = url.pathname === "/board" ? openTaskKey(url.search) : null;
	const open = openTaskKey(search) !== null;
	if (pathname === "/board" && !open && /^\/board\/card\/\w+$/.test(href))
		return { to: href, state: { [OVER_PAGE]: true } };
	// Focus mode shows nothing but its own task.
	if (key === null || pathname.startsWith("/focus")) return { to: href };
	return {
		to: `${pathname}${searchWithTask(search, key)}${url.hash}`,
		replace: open,
		state: open ? state : { ...state, [OVER_PAGE]: true },
	};
}

/**
 * Link props that open a task's address over the current page (#600). Any other
 * address stays as it is; a card opened on the Board also notes that the Board is
 * below it (#630). From one task to another the entry is replaced, so that Back
 * always closes the drawer.
 */
export function useTaskLink() {
	const location = useLocation();
	return (href: string) => linkFrom(location, href);
}

const CLOSE_TASK = "camel:close-task";

/**
 * Closes the open drawer and runs `then` once it is gone, which a draft can
 * still prevent. False when there is no drawer; `then` never runs in that case.
 */
export const closeTaskThen = (then: () => void) =>
	!window.dispatchEvent(
		new CustomEvent(CLOSE_TASK, { detail: then, cancelable: true }),
	);

/** The drawer's side of `closeTaskThen`. `close` must be stable. */
export function useCloseRequests(close: (then: () => void) => void) {
	useEffect(() => {
		const onRequest = (event: Event) => {
			event.preventDefault();
			close((event as CustomEvent<() => void>).detail);
		};
		window.addEventListener(CLOSE_TASK, onRequest);
		return () => window.removeEventListener(CLOSE_TASK, onRequest);
	}, [close]);
}

/** For what is no link: opens an address like `useTaskLink` does. Stable. */
export function useOpenTask() {
	const navigate = useNavigate();
	const location = useLocation();
	const locationRef = useRef(location);
	locationRef.current = location;
	return useCallback(
		(href: string) => {
			const { to, ...options } = linkFrom(locationRef.current, href);
			void navigate(to, options);
		},
		[navigate],
	);
}
