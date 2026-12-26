// #472 (R10): deleting a project. A customized one first asks where the cards
// of each of its columns go.
import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import { MoveColumnFields } from "../../shared/MoveTaskFields";
import type {
	ProjectDeletion,
	ProjectDeletionChoices,
} from "./projectDeletion";
import TrackerConfirmDialog from "./TrackerConfirmDialog";

interface Props {
	workspaceId: number;
	projectId: number;
	description: string;
	/** Rejects with `project_delete` when the preview is outdated. */
	onConfirm: (choices?: ProjectDeletionChoices) => Promise<void>;
	onCancel: () => void;
}

const presetOf = ({ columns }: ProjectDeletion) =>
	Object.fromEntries(
		(columns?.rows ?? []).flatMap(({ from, suggested }) =>
			suggested === null ? [] : [[from.id, suggested]],
		),
	) as Record<number, number>;

export function ProjectDeleteDialog({
	workspaceId,
	projectId,
	description,
	onConfirm,
	onCancel,
}: Props) {
	const [preview, setPreview] = useState<ProjectDeletion | null>(null);
	const [chosen, setChosen] = useState<Record<number, number>>({});
	const [note, setNote] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const load = useCallback(async () => {
		setPreview(null);
		try {
			const next = await api.getTrackerProjectDeletion(workspaceId, projectId);
			setChosen(presetOf(next));
			setPreview(next);
		} catch {
			setNote("Couldn't read the project. Close and try again.");
		}
	}, [workspaceId, projectId]);

	useEffect(() => {
		void load();
	}, [load]);

	const rows = preview?.columns?.rows ?? [];
	const confirm = async () => {
		if (!preview) return;
		setBusy(true);
		setNote(null);
		try {
			await onConfirm(
				preview.columns && {
					confirm: preview.token,
					moveColumns: rows.map(({ from }) => ({
						from: from.id,
						to: chosen[from.id],
					})),
				},
			);
		} catch {
			setNote("This project changed in the meantime. Please check again.");
			await load();
		}
		setBusy(false);
	};

	return (
		<TrackerConfirmDialog
			ariaLabel="Confirm delete project"
			title="Delete this project?"
			description={description}
			onCancel={onCancel}
			onConfirm={confirm}
			confirmDisabled={
				busy || !preview || rows.some(({ from }) => !chosen[from.id])
			}
		>
			{note && (
				<p role="alert" className="mt-2 text-sm text-warning-900">
					{note}
				</p>
			)}
			{preview?.columns && (
				<>
					<p className="mt-3 text-neutral-600 text-sm">
						Cards of its own columns move to these columns:
					</p>
					<MoveColumnFields
						columns={preview.columns}
						chosen={chosen}
						onChoose={(from, to) =>
							setChosen((now) => ({ ...now, [from]: to }))
						}
					/>
				</>
			)}
		</TrackerConfirmDialog>
	);
}
