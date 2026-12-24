import { type ComponentProps, createContext, useContext } from "react";
import { UnifiedListRow } from "./UnifiedListRow";
export type ListEditors = Omit<
	ComponentProps<typeof UnifiedListRow>,
	"item" | "frame"
>;
export const ListEditorContext = createContext<ListEditors | null>(null);
export function ListRow({
	item,
	frame,
}: Pick<ComponentProps<typeof UnifiedListRow>, "item" | "frame">) {
	const editors = useContext(ListEditorContext);
	if (!editors) throw new Error("ListRow requires ListEditorContext");
	return <UnifiedListRow item={item} frame={frame} {...editors} />;
}
