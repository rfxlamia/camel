import { useEffect, useRef } from "react";

/**
 * Calls `reload` when the live stream opens, again or for the first time since
 * this mounted: events sent while it was not open are lost.
 */
export function useReconnect(
	connectionRevision: number | undefined,
	reload: () => unknown,
) {
	const seenRevision = useRef(connectionRevision);
	useEffect(() => {
		if (seenRevision.current === connectionRevision) return;
		seenRevision.current = connectionRevision;
		void reload();
	}, [connectionRevision, reload]);
}
