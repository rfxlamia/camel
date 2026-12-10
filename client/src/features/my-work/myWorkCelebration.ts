import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import {
	getMyWorkMutationSnapshot,
	subscribeToMyWorkMutations,
} from "../../shared/workItemMutations";

// Identities whose Mark done a mounted row watched go pending. Only those
// celebrate: an Active-scope row unmounts on pending, so its completion never
// replays later in All, and a regrouped (remounted) row still gets its moment.
const armed = new Set<string>();

/**
 * True for the row that should play the Mark done celebration: a mounted row
 * saw this item's mutation pending, and it has now succeeded. Fires once per
 * pending → success cycle; a reopened item that is marked done again re-arms.
 */
export function useCelebrateOnce(identity: string): boolean {
	const status = useSyncExternalStore(
		subscribeToMyWorkMutations,
		() => getMyWorkMutationSnapshot(identity)?.status,
		() => undefined,
	);
	const [celebrating, setCelebrating] = useState(false);
	// Layout effect so the animation class lands before the first paint.
	// StrictMode re-runs this on mount: the second run finds nothing armed and
	// leaves the state from the first run in place.
	useLayoutEffect(() => {
		if (status === "pending") armed.add(identity);
		else if (status === "success" && armed.delete(identity)) {
			setCelebrating(true);
		}
	}, [status, identity]);
	return celebrating;
}

/** Test-only reset for the process-local armed set. */
export function resetMyWorkCelebrationsForTests(): void {
	armed.clear();
}
