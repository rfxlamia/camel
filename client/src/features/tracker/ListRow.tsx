import { type ComponentProps, createContext, useContext } from "react";
import type { WorkItem } from "./trackerTypes";
import { UnifiedListRow } from "./UnifiedListMetadata";
export type ListEditors = Omit<ComponentProps<typeof UnifiedListRow>, "item">;
export const ListEditorContext = createContext<ListEditors | null>(null);
export function ListRow({ item }: { item: WorkItem }) {
	const editors = useContext(ListEditorContext);
	if (!editors) throw new Error("ListRow requires ListEditorContext");
	return <UnifiedListRow item={item} {...editors} />;
}
