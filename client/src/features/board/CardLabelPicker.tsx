import { useMemo } from "react";
import { useTaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import { LabelDot } from "../../shared/TrackerGlyphs";
import type { PickerOption } from "../../shared/TrackerPropertyPicker";
import type { TrackerVocabulary } from "../../types";
import { CardOptionList } from "./CardOptionList";

interface Props {
	/** The card's saved labels; kept selectable even if the catalog drops them. */
	labels: TrackerVocabulary[];
	draft: number[];
	onToggle: (labelId: number) => void;
}

/**
 * Label list for the card's label popover. Mounted only while the popover
 * is open, so closed cards never subscribe to the catalogs.
 */
export function CardLabelPicker({ labels, draft, onToggle }: Props) {
	const catalogs = useTaskMetadataCatalogs();
	const entry = catalogs.label;

	const pickable = useMemo<TrackerVocabulary[]>(() => {
		const listed = entry.status === "ready" ? entry.items : [];
		const missing = labels.filter((l) => !listed.some((i) => i.id === l.id));
		return [...listed, ...missing].sort(
			(a, b) => a.position - b.position || a.id - b.id,
		);
	}, [labels, entry]);

	const options = useMemo<PickerOption[]>(
		() =>
			pickable.map((label) => ({
				id: String(label.id),
				label: label.name,
				icon: <LabelDot colour={label.colour} />,
				selected: draft.includes(label.id),
			})),
		[pickable, draft],
	);

	// An empty catalog still lists the card's own labels so they can be removed.
	const status =
		entry.status === "empty" && pickable.length > 0 ? "ready" : entry.status;

	return (
		<CardOptionList
			status={status}
			onRetry={() => catalogs.retry("label")}
			options={options}
			onChoose={(id) => onToggle(Number(id))}
			multiple
			searchLabel="Search labels"
			listLabel="Workspace labels"
			loadingText="Loading labels…"
			failedText="Couldn't load labels."
			emptyText="No labels in this workspace yet."
		/>
	);
}
