import { useCardEditingLease } from "../../shared/useCardEditingLease";
import type { WorkItem } from "./trackerTypes";
import type { OpenPicker } from "./useTrackerRowOpenPicker";
export function useTrackerRowEditingPresence(
	item: WorkItem,
	openPicker: OpenPicker,
) {
	useCardEditingLease(
		item.source === "board" ? item.id : null,
		openPicker !== null && openPicker !== "kebab",
	);
}
