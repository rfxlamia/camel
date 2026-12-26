// #564: what the "Archived" filter shows on Projects.
import { Folder } from "lucide-react";
import { Link } from "react-router";
import { buttonSecondaryClass, linkClass } from "../../shared/atomClasses";
import { ProjectIcon } from "../../shared/ProjectIcon";
import type { TrackerProject } from "./trackerTypes";
import type { ArchivedProjectList } from "./useArchivedProjects";
import { useBringBackProject } from "./useBringBackProject";

const rowButton = `${buttonSecondaryClass} shrink-0 aria-disabled:cursor-not-allowed aria-disabled:text-disabled any-pointer-coarse:min-h-11`;

const since = (iso: string) =>
	new Date(iso).toLocaleDateString("en-GB", {
		day: "numeric",
		month: "short",
		year: "numeric",
	});

export function ArchivedProjects({
	workspaceId,
	list,
	visible,
	search,
}: {
	workspaceId: number;
	list: ArchivedProjectList;
	/** The ones that match the search. */
	visible: TrackerProject[];
	search: string;
}) {
	const { busy, bringBack } = useBringBackProject(workspaceId, list.reload);

	if (list.projects === null) {
		return list.failed ? (
			<div
				role="alert"
				className="flex flex-wrap items-center gap-3 px-4 py-8 text-sm md:px-6"
			>
				<p className="text-error-900">Couldn't load archived projects.</p>
				<button
					type="button"
					onClick={() => void list.reload()}
					className={rowButton}
				>
					Try again
				</button>
			</div>
		) : (
			<p className="px-4 py-8 text-center text-muted text-sm md:px-6">
				Loading archived projects…
			</p>
		);
	}
	if (visible.length === 0) {
		return (
			<p className="px-4 py-16 text-center text-muted text-sm md:px-6">
				{list.projects.length === 0
					? "No archived projects."
					: `No archived projects match “${search.trim()}”.`}
			</p>
		);
	}
	return (
		<ul
			aria-label="Archived projects"
			className="divide-y divide-line px-4 py-3 md:px-6"
		>
			{visible.map((project) => (
				<li key={project.id} className="flex items-center gap-3 py-3">
					<ProjectIcon
						name={project.icon}
						size={18}
						fallback={<Folder size={18} aria-hidden />}
					/>
					<div className="min-w-0 flex-1">
						<Link
							to={`/projects/${project.id}`}
							className={`${linkClass} wrap-anywhere text-sm`}
						>
							{project.name}
						</Link>
						{project.archivedAt && (
							<p className="text-muted text-xs">
								Archived {since(project.archivedAt)}
							</p>
						)}
					</div>
					<button
						type="button"
						aria-label={`Bring back ${project.name}`}
						aria-disabled={busy}
						onClick={() => void bringBack(project)}
						className={rowButton}
					>
						Bring back
					</button>
				</li>
			))}
		</ul>
	);
}
