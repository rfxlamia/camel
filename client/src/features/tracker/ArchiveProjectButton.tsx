// #564: every member may archive a project, and bring it back.
import { Archive } from "lucide-react";
import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../../api";
import { ModalDialog } from "../../shared/ModalDialog";
import { useShowToast } from "../../shared/ToastContext";
import { refusalReason } from "./projectSaveError";
import {
	primaryButtonClass,
	secondaryButtonClass,
} from "./trackerDialogButtons";
import type { TrackerProject } from "./trackerTypes";

export function ArchiveProjectButton({
	workspaceId,
	project,
	className,
}: {
	workspaceId: number;
	project: TrackerProject;
	className?: string;
}) {
	const navigate = useNavigate();
	const showToast = useShowToast();
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const cancelRef = useRef<HTMLButtonElement>(null);

	const archive = async () => {
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			await api.archiveTrackerProject(workspaceId, project.id);
			showToast(`${project.name} is archived.`, "success");
			navigate("/projects");
		} catch (err) {
			setError(
				refusalReason(err) ??
					"Couldn't archive the project. Check your connection and try again.",
			);
			setBusy(false);
		}
	};

	return (
		<>
			<button
				type="button"
				aria-label="Archive project"
				title="Archive project"
				onClick={(e) => {
					// The dialog hands focus back here on Cancel.
					e.currentTarget.focus();
					setError(null);
					setOpen(true);
				}}
				className={className}
			>
				<Archive size={16} aria-hidden />
			</button>
			{open && (
				<ModalDialog
					title={`Archive ${project.name}?`}
					busy={busy}
					onClose={() => setOpen(false)}
					initialFocusRef={cancelRef}
				>
					<p className="mt-2 text-muted text-sm">
						Its work leaves the Board, My Work and every list, and nobody can
						change it until somebody brings it back. Nothing is deleted. You
						find it on Projects, under Archived.
					</p>
					{error && (
						<p role="alert" className="mt-3 text-error-900 text-sm">
							{error}
						</p>
					)}
					<div className="mt-5 flex flex-wrap justify-end gap-2">
						<button
							ref={cancelRef}
							type="button"
							onClick={() => setOpen(false)}
							disabled={busy}
							className={secondaryButtonClass}
						>
							Cancel
						</button>
						<button
							type="button"
							onClick={() => void archive()}
							aria-disabled={busy}
							className={primaryButtonClass}
						>
							Archive
						</button>
					</div>
				</ModalDialog>
			)}
		</>
	);
}
