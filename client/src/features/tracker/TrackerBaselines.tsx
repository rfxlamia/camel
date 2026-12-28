import { Camera, Ellipsis } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { refusalReason } from "./projectSaveError";
import { TimelineMenu } from "./TimelineMenu";
import { TrackerBaselineComparison } from "./TrackerBaselineComparison";
import { TrackerBaselineDialog } from "./TrackerBaselineDialog";
import type { TrackerProject, WorkItem } from "./trackerTypes";
import { useProjectBaselines } from "./useProjectBaselines";

/** The day a baseline was saved, in the reader's time zone. */
export const savedOn = (createdAt: string) =>
	new Date(createdAt).toLocaleDateString(undefined, {
		day: "numeric",
		month: "short",
		year: "numeric",
	});

/**
 * The project's baselines above its Timeline: saving one, and picking one to
 * compare with. Nothing is picked until the reader does (#412). Mount it under
 * a `key` of the project id.
 */
export function TrackerBaselines({
	reportView = false,
	navigation,
	phaseForm,
	workspaceId,
	project,
	itemsByPhase,
	onReload,
}: {
	reportView?: boolean;
	navigation?: ReactNode;
	phaseForm?: (close: () => void) => ReactNode;
	workspaceId: number;
	project: TrackerProject;
	/** Every Task of the project, whatever filter is on. */
	itemsByPhase: Map<number | null, WorkItem[]>;
	/** Reloads the project, after the server refused a save. */
	onReload: () => Promise<unknown>;
}) {
	const { baselines, loaded, failed, save } = useProjectBaselines(
		workspaceId,
		project,
	);
	const [selected, setSelected] = useState<number | null>(null);
	const [saving, setSaving] = useState(false);
	const barRef = useRef<HTMLDivElement>(null);
	const canManage = project.canManage ?? false;
	const compared = baselines.find(({ id }) => id === selected);

	const controls = (close?: () => void) => (
		<div
			className={
				reportView
					? "flex min-w-0 flex-wrap items-center gap-3"
					: "flex flex-col gap-1 peer-has-[form]:hidden"
			}
		>
			{baselines.length > 0 && (
				<label
					className={
						reportView
							? "flex min-w-0 max-w-full flex-wrap items-center gap-x-2 text-label"
							: "flex min-w-0 flex-col gap-1 px-2 text-muted text-sm"
					}
				>
					{reportView ? "Compare schedule with" : "Compare with"}
					<select
						value={selected ?? ""}
						onChange={({ target: { value } }) => {
							setSelected(value === "" ? null : Number(value));
							close?.();
						}}
						className={
							reportView
								? "min-h-9 min-w-0 max-w-full cursor-pointer bg-transparent font-medium text-strong hover:bg-subtle"
								: "min-h-9 w-full min-w-0 bg-transparent"
						}
					>
						<option value="">No comparison</option>
						{baselines.map(({ id, name, createdAt }) => (
							<option key={id} value={id}>
								{name} (saved {savedOn(createdAt)})
							</option>
						))}
					</select>
				</label>
			)}
			{canManage && (
				<button
					type="button"
					className="flex min-h-9 items-center gap-2 rounded-md px-2 text-sm hover:bg-subtle"
					onClick={() => {
						close?.();
						setSaving(true);
					}}
				>
					<Camera size={14} aria-hidden />
					Save schedule snapshot
				</button>
			)}
		</div>
	);
	return (
		<>
			{reportView ? (
				<div
					ref={barRef}
					tabIndex={-1}
					className="flex flex-wrap items-center gap-x-4 gap-y-1"
				>
					{loaded && !failed && !baselines.length && (
						<p className="text-muted">No schedule snapshots yet.</p>
					)}
					{controls()}
				</div>
			) : (
				<div className="flex min-w-0 flex-wrap items-center justify-end gap-1 px-4 pb-3 md:px-6 @min-[70rem]/project:py-3 @min-[70rem]/project:pl-0 any-pointer-coarse:[&_button]:min-h-11">
					{navigation}
					<div ref={barRef} tabIndex={-1}>
						<TimelineMenu
							label="Timeline options"
							title="Timeline options"
							trigger={<Ellipsis size={18} aria-hidden />}
							disabled={!canManage && !baselines.length}
							phaseTour={canManage}
						>
							{(close) => (
								<>
									{phaseForm?.(close)}
									{controls(close)}
								</>
							)}
						</TimelineMenu>
					</div>
				</div>
			)}
			<div
				className={
					reportView
						? "min-w-0 [&>section]:mt-3 [&>section]:border-0 [&>section]:p-0"
						: "col-span-full min-w-0 px-4 md:px-6"
				}
			>
				{failed && (
					<p role="alert" className="pb-3 text-error-700 text-sm">
						Couldn't load baselines.
					</p>
				)}
				{compared && (
					<TrackerBaselineComparison
						workspaceId={workspaceId}
						projectId={project.id}
						baselineId={compared.id}
						name={compared.name}
						phases={project.phases}
						items={[...itemsByPhase.values()].flat()}
					/>
				)}
				{saving && (
					<TrackerBaselineDialog
						onClose={() => setSaving(false)}
						returnFocusRef={barRef}
						onSave={async (name) => {
							try {
								await save(name);
							} catch (err) {
								if (refusalReason(err) !== null) void onReload();
								throw err;
							}
						}}
					/>
				)}
			</div>
		</>
	);
}
