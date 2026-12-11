import { PriorityGlyph, priorityBars } from "../../shared/TrackerGlyphs";
import type { PickerOption } from "../../shared/TrackerPropertyPicker";
import { NO_PRIORITY, sortStatusesByPosition } from "../../shared/trackerUtils";
import type { TrackerVocabulary } from "../../types";

/**
 * Picker options for a card's priority: "No priority" first, then the
 * catalog by position. A current priority the catalog no longer lists stays
 * selectable. Mirrors the panel's builder in BoardCardTaxonomyFields, which
 * is over the line budget; fold the two together when that file is split.
 */
export function buildCardPriorityOptions(
	catalog: TrackerVocabulary[],
	current: TrackerVocabulary | null,
): PickerOption[] {
	const merged =
		current && !catalog.some((p) => p.id === current.id)
			? [...catalog, current]
			: catalog;
	const ordered = sortStatusesByPosition(merged);
	return [
		{
			id: NO_PRIORITY,
			label: "No priority",
			selected: current === null,
			icon: <PriorityGlyph bars={0} />,
		},
		...ordered.map((p) => ({
			id: String(p.id),
			label: p.name,
			selected: p.id === current?.id,
			icon: <PriorityGlyph bars={priorityBars(ordered, p.id)} />,
		})),
	];
}
