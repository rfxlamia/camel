import { buttonSecondaryClass } from "../../shared/atomClasses";
import type { TrackerProject } from "./trackerTypes";
import { useBringBackProject } from "./useBringBackProject";

/** Above an item of an archived project (#564), which can only be read. */
export function ArchivedItemNotice({
	workspaceId,
	project,
	onDone,
}: {
	workspaceId: number;
	/** Undefined until its name is loaded. */
	project: TrackerProject | undefined;
	onDone: () => unknown;
}) {
	const { busy, bringBack } = useBringBackProject(workspaceId, onDone);
	return (
		<div className="flex flex-wrap items-center justify-between gap-3 border-line border-b bg-subtle px-4 py-3 md:px-6">
			<p role="status" className="wrap-anywhere min-w-0 text-content text-sm">
				{project ? `${project.name} is archived` : "This project is archived"},
				so nobody can change this. Bring the project back to go on with it.
			</p>
			{project && (
				<button
					type="button"
					aria-disabled={busy}
					onClick={() => void bringBack(project)}
					className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
				>
					Bring back
				</button>
			)}
		</div>
	);
}
