import { proseLinkClass } from "../../shared/atomClasses";
import { focusPage } from "./focusPage";
import type { TrackerProject } from "./trackerTypes";

interface Props {
	project: TrackerProject;
	/** Opens Project settings, where a manager is appointed. */
	onAppoint: () => void;
}

/**
 * Tells Owners and Admins that nobody else can change this project's phases.
 * Projects from before Project Managers have none until one is appointed.
 */
export function TrackerNoManagerHint({ project, onAppoint }: Props) {
	if (!project.canAppoint || project.managers?.length !== 0) return null;
	return (
		<p className="px-4 pt-3 text-label text-sm md:px-6">
			This project has no manager, so only Owners and Admins can change its
			phases.{" "}
			<button
				type="button"
				onClick={() => {
					// On close, focus returns to what had it now; this hint may be gone by then.
					focusPage();
					onAppoint();
				}}
				className={`${proseLinkClass} any-pointer-coarse:min-h-11`}
			>
				Appoint a manager
			</button>
		</p>
	);
}
