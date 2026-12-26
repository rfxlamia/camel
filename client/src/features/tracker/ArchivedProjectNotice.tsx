import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { buttonPrimaryClass, linkClass } from "../../shared/atomClasses";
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
			<button
				type="button"
				aria-disabled={busy}
				onClick={() => void bringBack(project)}
				className={`${buttonPrimaryClass} mt-4 any-pointer-coarse:min-h-11`}
			>
				Bring back
			</button>
			<Link to="/projects" className={`${linkClass} mt-4 text-sm`}>
				All projects
			</Link>
		</div>
	);
}
