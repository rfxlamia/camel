// #564: deleting a project. Its work stays in the workspace, after a look at
// what it loses, or goes to Trash with the project, which takes one more yes.
import { useId, useState } from "react";
import { useNavigate } from "react-router";
import { ApiError, api } from "../../api";
import { refusalMessage } from "../../shared/apiRequest";
import { PreviewGroups } from "../../shared/PreviewGroups";
import { useShowToast } from "../../shared/ToastContext";
import { type ChosenColumns, movesOf, presetOf } from "./columnReturn";
import { ProjectPreviewNote, ReturnColumns } from "./ProjectPreviewParts";
import {
	type ProjectDeletion,
	type ProjectDeletionChoices,
	workText,
} from "./projectDeletion";
import { refusalReason } from "./projectSaveError";
import TrackerConfirmDialog from "./TrackerConfirmDialog";
import { useProjectPreview } from "./useProjectPreview";

interface Props {
	workspaceId: number;
	project: { id: number; name: string };
	/** The project cannot be deleted as it is now: the page is out of date. */
	onReload: () => unknown;
	onClose: () => void;
}

const optionClass =
	"flex min-h-8 items-center gap-2 text-sm any-pointer-coarse:min-h-11";

/** Rejects with `project_delete` when the preview is outdated. */
function useDeleteProject({ workspaceId, project, onReload, onClose }: Props) {
	const showToast = useShowToast();
	const navigate = useNavigate();
	return async (choices: ProjectDeletionChoices) => {
		try {
			await api.deleteTrackerProject(workspaceId, project.id, choices);
			showToast(`${project.name} is in Trash for 30 days.`, "success");
			navigate("/projects");
		} catch (err) {
			const refused = refusalReason(err);
			if (refused !== null) {
				onClose();
				showToast(refused, "error");
				await onReload();
				return;
			}
			if (err instanceof ApiError && err.code === "project_delete") throw err;
			// Another column or a fix elsewhere gets past these.
			const reason =
				refusalMessage(err) ??
				(err instanceof ApiError && err.status === 400 ? err.message : null);
			showToast(
				reason ??
					"Couldn't delete the project. Check your connection and try again.",
				"error",
			);
		}
	};
}

export function ProjectDeleteDialog(props: Props) {
	const { workspaceId, project, onClose } = props;
	const remove = useDeleteProject(props);
	const [wanted, setWanted] = useState<"keep" | "trash">("keep");
	const [sure, setSure] = useState(false);
	const [chosen, setChosen] = useState<ChosenColumns>({});
	const { preview, note, busy, confirm } = useProjectPreview({
		load: () => api.getTrackerProjectDeletion(workspaceId, project.id),
		onLoaded: (next) => {
			setChosen(presetOf(next));
			setSure(false);
		},
	});

	const held = preview ? workText(preview.counts) : "";
	const work =
		wanted === "trash" && held && !preview?.trashBlocked ? "trash" : "keep";
	const moveColumns = preview && movesOf(preview, chosen);
	const ready = work === "trash" ? sure : moveColumns !== null;

	return (
		<TrackerConfirmDialog
			ariaLabel="Confirm delete project"
			title="Delete this project?"
			description={`“${project.name}” goes to Trash. Anyone in this workspace can restore it for 30 days.`}
			confirmLabel={work === "trash" ? "Move to Trash" : "Delete project"}
			confirmDisabled={busy || !ready}
			onCancel={onClose}
			onConfirm={() =>
				confirm(({ token, columns }) =>
					remove({
						work,
						confirm: token,
						...(work === "keep" && columns && moveColumns && { moveColumns }),
					}),
				)
			}
		>
			<ProjectPreviewNote note={note} />
			{!preview && !note && (
				<p role="status" className="mt-3 text-muted text-sm">
					Counting its work…
				</p>
			)}
			{preview && !held && (
				<p className="mt-3 text-sm">It has no Epics or Tasks.</p>
			)}
			{preview && held && (
				<WorkChoice
					preview={preview}
					held={held}
					work={work}
					onWork={(next) => {
						setWanted(next);
						setSure(false);
					}}
					sure={sure}
					onSure={setSure}
				/>
			)}
			{preview?.columns && work === "keep" && (
				<ReturnColumns
					columns={preview.columns}
					chosen={chosen}
					onChange={setChosen}
				/>
			)}
		</TrackerConfirmDialog>
	);
}

function WorkChoice({
	preview: { archived, losses, trashBlocked },
	held,
	work,
	onWork,
	sure,
	onSure,
}: {
	preview: ProjectDeletion;
	/** Its work, in words. */
	held: string;
	work: "keep" | "trash";
	onWork: (work: "keep" | "trash") => void;
	sure: boolean;
	onSure: (sure: boolean) => void;
}) {
	const id = useId();
	const option = (value: "keep" | "trash", label: string) => (
		<label className={optionClass}>
			<input
				type="radio"
				name={id}
				checked={work === value}
				disabled={value === "trash" && trashBlocked !== undefined}
				aria-describedby={
					value === "trash" && trashBlocked ? `${id}-blocked` : undefined
				}
				onChange={() => onWork(value)}
				className="accent-primary-600"
			/>
			{label}
		</label>
	);
	return (
		<>
			<fieldset className="mt-3">
				<legend className="text-muted text-sm">
					It has {held}. What happens to this work?
				</legend>
				{option("keep", "Keep the Tasks in the workspace")}
				{option("trash", "Move the work to Trash with the project")}
			</fieldset>
			{trashBlocked && (
				<p id={`${id}-blocked`} className="break-words text-muted text-xs">
					Work on an agent board cannot go to Trash: {trashBlocked.join(", ")}.{" "}
					{archived &&
						"Bring the project back first to move it off that board."}
				</p>
			)}
			{work === "keep" && archived && (
				<p className="mt-2 text-sm">
					Its Tasks show on the Board and in lists again.
				</p>
			)}
			{work === "keep" && losses.length > 0 && (
				<PreviewGroups label="What the kept Tasks lose" groups={losses} />
			)}
			{work === "trash" && (
				<label className={`${optionClass} mt-2`}>
					<input
						type="checkbox"
						checked={sure}
						onChange={(event) => onSure(event.target.checked)}
						className="accent-primary-600"
					/>
					Yes, move {held} to Trash too
				</label>
			)}
		</>
	);
}
