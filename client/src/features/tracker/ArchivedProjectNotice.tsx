import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
	linkClass,
} from "../../shared/atomClasses";
import { ProjectDeleteDialog } from "./ProjectDeleteDialog";
import type { TrackerProject } from "./trackerTypes";
import { useBringBackProject } from "./useBringBackProject";

/** The page of an archived project (#564). */
export function ArchivedProjectNotice({
	workspaceId,
	project,
	onDone,
}: {
	workspaceId: number;
	project: TrackerProject;
	onDone: () => unknown;
}) {
	const { busy, bringBack } = useBringBackProject(workspaceId, onDone);
	const [deleting, setDeleting] = useState(false);
	const headingRef = useRef<HTMLHeadingElement>(null);
	// The controls that had focus are gone when it was archived just now.
	useEffect(() => headingRef.current?.focus(), []);

	return (
		<div className="flex min-h-full flex-col items-center bg-surface px-4 py-16 text-center md:px-6">
			<h1
				ref={headingRef}
				tabIndex={-1}
				className="wrap-anywhere font-semibold text-base text-content focus:outline-none"
			>
				{project.name} is archived
			</h1>
			<p className="mt-1 max-w-sm text-muted text-sm">
				Its work is kept, but it is on no Board or list and nobody can change
				it. Bring it back to go on with it.
			</p>
			<div className="mt-4 flex flex-wrap justify-center gap-2">
				<button
					type="button"
					aria-disabled={busy}
					onClick={() => void bringBack(project)}
					className={`${buttonPrimaryClass} any-pointer-coarse:min-h-11`}
				>
					Bring back
				</button>
				{project.canAppoint && (
					<button
						type="button"
						onClick={(event) => {
							// The dialog hands focus back here on Cancel.
							event.currentTarget.focus();
							setDeleting(true);
						}}
						className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
					>
						Delete project
					</button>
				)}
			</div>
			{deleting && (
				<ProjectDeleteDialog
					workspaceId={workspaceId}
					project={project}
					onReload={onDone}
					onClose={() => setDeleting(false)}
				/>
			)}
			<Link to="/projects" className={`${linkClass} mt-4 text-sm`}>
				All projects
			</Link>
		</div>
	);
}
