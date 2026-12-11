import { Folder } from "lucide-react";
import { useTaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import type { PickerOption } from "../../shared/TrackerPropertyPicker";
import { CardOptionList } from "./CardOptionList";
import { CardPlacementFace } from "./CardPlacementFace";
import { CardSingleSelectChip } from "./CardSingleSelectChip";
import { useCardCatalogCreate } from "./useCardCatalogCreate";

const NO_PROJECT = "no-project";

interface Props {
	projectId: number | null;
	projectName: string | null;
	/** Omit for a read-only chip (drag overlay, previews). */
	onChange?: (projectId: number | null) => Promise<unknown> | undefined;
}

/**
 * Project chip on a board card. With `onChange` it opens a single-select
 * project picker; choosing one saves at once (the caller clears the phase).
 */
export function CardProjectChip({ projectId, projectName, onChange }: Props) {
	const face = (
		<CardPlacementFace
			icon={Folder}
			label="Project"
			name={projectName}
			emptyText="No project"
		/>
	);
	if (!onChange) return face;
	return (
		<CardSingleSelectChip
			ariaLabel={projectName ? `Project: ${projectName}` : "Project: none"}
			title="Project"
			face={face}
			current={projectId}
			onChange={onChange}
			renderPicker={(pick) => (
				<CardProjectPicker
					projectId={projectId}
					projectName={projectName}
					onPick={pick}
				/>
			)}
		/>
	);
}

/** Mounted only while the popover is open, so closed chips skip the catalog. */
function CardProjectPicker({
	projectId,
	projectName,
	onPick,
}: {
	projectId: number | null;
	projectName: string | null;
	onPick: (projectId: number | null) => void;
}) {
	const catalogs = useTaskMetadataCatalogs();
	const { createProject } = useCardCatalogCreate();
	const entry = catalogs.project;
	const listed = entry.status === "ready" ? entry.items : [];
	const projects = [...listed]
		.sort((a, b) => a.position - b.position || a.id - b.id)
		.map((p) => ({ id: p.id, name: p.name }));
	// A project the catalog no longer lists stays visible as the selection.
	if (projectId !== null && !projects.some((p) => p.id === projectId)) {
		projects.unshift({ id: projectId, name: projectName ?? "Current project" });
	}
	const options: PickerOption[] = [
		{ id: NO_PROJECT, label: "No project", selected: projectId === null },
		...projects.map((p) => ({
			id: String(p.id),
			label: p.name,
			selected: p.id === projectId,
		})),
	];
	// "No project" is always a valid choice, so an empty catalog still lists it.
	const status = entry.status === "empty" ? "ready" : entry.status;
	return (
		<CardOptionList
			status={status}
			onRetry={() => catalogs.retry("project")}
			options={options}
			onChoose={(id) => onPick(id === NO_PROJECT ? null : Number(id))}
			searchLabel="Set project or create new"
			listLabel="Projects"
			loadingText="Loading projects…"
			failedText="Couldn't load projects."
			emptyText="No projects in this workspace yet."
			create={{
				label: (name) => `Create project "${name}"`,
				onCreate: async (name) => {
					const created = await createProject(name);
					onPick(created.id);
				},
			}}
		/>
	);
}
