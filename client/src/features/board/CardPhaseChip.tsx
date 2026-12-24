import { Signpost } from "lucide-react";
import { useTaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import type { PickerOption } from "../../shared/TrackerPropertyPicker";
import { CardOptionList } from "./CardOptionList";
import { CardPlacementFace } from "./CardPlacementFace";
import { CardSingleSelectChip } from "./CardSingleSelectChip";
import { useCardCatalogCreate } from "./useCardCatalogCreate";

const NO_PHASE = "no-phase";

interface Props {
	/** The card's project; phases are only pickable within it. */
	projectId: number;
	phaseId: number | null;
	phaseName: string | null;
	/** Omit for a read-only chip (drag overlay, previews). */
	onChange?: (phaseId: number | null) => Promise<unknown> | undefined;
}

/**
 * Phase chip on a board card that belongs to a project. With `onChange` it
 * opens a picker of that project's phases; choosing one saves at once.
 */
export function CardPhaseChip({
	projectId,
	phaseId,
	phaseName,
	onChange,
}: Props) {
	const face = (
		<CardPlacementFace
			icon={Signpost}
			label="Phase"
			name={phaseName}
			emptyText="No phase"
		/>
	);
	if (!onChange) return face;
	return (
		<CardSingleSelectChip
			ariaLabel={phaseName ? `Phase: ${phaseName}` : "Phase: none"}
			title="Phase"
			face={face}
			current={phaseId}
			onChange={onChange}
			renderPicker={(pick) => (
				<CardPhasePicker
					projectId={projectId}
					phaseId={phaseId}
					phaseName={phaseName}
					onPick={pick}
				/>
			)}
		/>
	);
}

/** Mounted only while the popover is open, so closed chips skip the catalog. */
function CardPhasePicker({
	projectId,
	phaseId,
	phaseName,
	onPick,
}: Omit<Props, "onChange"> & { onPick: (phaseId: number | null) => void }) {
	const catalogs = useTaskMetadataCatalogs();
	const { createPhase } = useCardCatalogCreate();
	const entry = catalogs.project;
	const project =
		entry.status === "ready"
			? entry.items.find((p) => p.id === projectId)
			: undefined;
	// Only for people who manage the project; the server refuses anyone else.
	const canCreate = project?.canManage ?? false;
	const phases = [...(project?.phases ?? [])]
		.sort((a, b) => a.position - b.position || a.id - b.id)
		.map((ph) => ({ id: ph.id, name: ph.name }));
	// A phase the catalog no longer lists stays visible as the selection.
	if (phaseId !== null && !phases.some((ph) => ph.id === phaseId)) {
		phases.unshift({ id: phaseId, name: phaseName ?? "Current phase" });
	}
	const options: PickerOption[] = [
		{ id: NO_PHASE, label: "No phase", selected: phaseId === null },
		...phases.map((ph) => ({
			id: String(ph.id),
			label: ph.name,
			selected: ph.id === phaseId,
		})),
	];
	// "No phase" is always a valid choice, so an empty catalog still lists it.
	const status = entry.status === "empty" ? "ready" : entry.status;
	return (
		<CardOptionList
			status={status}
			onRetry={() => catalogs.retry("project")}
			options={options}
			onChoose={(id) => onPick(id === NO_PHASE ? null : Number(id))}
			searchLabel={canCreate ? "Set phase or create new" : "Set phase"}
			listLabel="Phases"
			loadingText="Loading phases…"
			failedText="Couldn't load phases."
			emptyText="No phases in this project yet."
			create={
				canCreate
					? {
							label: (name) => `Create phase "${name}"`,
							onCreate: async (name) => {
								const created = await createPhase(projectId, name);
								onPick(created.id);
							},
						}
					: undefined
			}
		/>
	);
}
