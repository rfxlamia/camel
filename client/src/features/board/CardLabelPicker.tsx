import { useMemo, useState } from "react";
import { useTaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import { LabelDot } from "../../shared/TrackerGlyphs";
import type { PickerOption } from "../../shared/TrackerPropertyPicker";
import type { TrackerVocabulary } from "../../types";
import { CardOptionList } from "./CardOptionList";
import { useCardCatalogCreate } from "./useCardCatalogCreate";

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
	const { createLabel } = useCardCatalogCreate();
	const entry = catalogs.label;
	// Labels made here, shown until the catalog refresh lists them.
	const [created, setCreated] = useState<TrackerVocabulary[]>([]);

	const pickable = useMemo<TrackerVocabulary[]>(() => {
		const merged = entry.status === "ready" ? [...entry.items] : [];
		for (const label of [...labels, ...created]) {
			if (!merged.some((i) => i.id === label.id)) merged.push(label);
		}
		return merged.sort((a, b) => a.position - b.position || a.id - b.id);
	}, [labels, entry, created]);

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
			searchLabel="Set labels or create new"
			listLabel="Workspace labels"
			loadingText="Loading labels…"
			failedText="Couldn't load labels."
			emptyText="No labels yet. Type a name to create one."
			create={{
				label: (name) => `Create label "${name}"`,
				onCreate: async (name) => {
					const label = await createLabel(name);
					setCreated((prev) => [...prev, label]);
					onToggle(label.id);
				},
			}}
		/>
	);
}
