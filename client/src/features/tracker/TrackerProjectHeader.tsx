import { Folder, Pencil, Settings, Trash2 } from "lucide-react";
import type { FormEvent, KeyboardEvent } from "react";
import { PageHeaderPortal } from "../../layout/pageHeaderSlot";
import { ProjectIcon } from "../../shared/ProjectIcon";
import { getTrackerPalette } from "../../shared/trackerPalette";
import { isProjectOverdue, rollup } from "../../shared/trackerRollup";
import { Input } from "../../shared/ui";
import type { TrackerItem, TrackerProject } from "../../types";
import { ArchiveProjectButton } from "./ArchiveProjectButton";
import { TrackerHealthPill } from "./TrackerHealthPill";
import { TrackerProgressChip } from "./TrackerProgressBar";

/** Rename, settings and delete share one quiet icon-button shape. */
const iconButtonBase =
	"grid size-8 shrink-0 place-items-center rounded-md text-label transition-[background-color,color,scale] duration-150 ease-out active:scale-[.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus any-pointer-coarse:size-11";
// Hover colours live apart: two hover:bg-* classes on one element resolve by
// stylesheet order, not class order.
const iconButtonClass = `${iconButtonBase} hover:bg-subtle hover:text-content`;
const dangerIconButtonClass = `${iconButtonBase} hover:bg-error-100 hover:text-error-900`;
const iconTileClass =
	"grid size-12 shrink-0 place-items-center rounded-md md:size-13";

interface Props {
	workspaceId: number;
	project: TrackerProject;
	items: TrackerItem[];
	renaming: boolean;
	nameDraft: string;
	onStartRename: () => void;
	onCancelRename: () => void;
	onSaveRename: () => void | Promise<void>;
	onNameDraftChange: (value: string) => void;
	onOpenDelete: () => void;
	onOpenIcon: () => void;
	onOpenSettings: () => void;
}

export default function TrackerProjectHeader({
	workspaceId,
	project,
	items,
	renaming,
	nameDraft,
	onStartRename,
	onCancelRename,
	onSaveRename,
	onNameDraftChange,
	onOpenDelete,
	onOpenIcon,
	onOpenSettings,
}: Props) {
	const palette = getTrackerPalette(project.id);
	const canManage = project.canManage ?? false;
	const icon = (
		<ProjectIcon
			name={project.icon}
			size={24}
			fallback={<Folder size={24} aria-hidden />}
		/>
	);
	const overdue = isProjectOverdue(project, items);
	const progress = rollup(items);
	// As on the project card: "On track" only with active work to judge;
	// an overdue phase shows even when the project has no tasks.
	const showHealth = progress.kind === "percent" || overdue;

	const handleRenameSubmit = (e: FormEvent) => {
		e.preventDefault();
		if (!nameDraft.trim()) return;
		void onSaveRename();
	};

	const handleRenameKeyDown = (e: KeyboardEvent) => {
		if (e.key === "Escape") onCancelRename();
	};

	return (
		<PageHeaderPortal
			crumbs={[{ label: "Projects", to: "/projects" }]}
			title={project.name}
			leading={
				canManage ? (
					<button
						type="button"
						aria-label="Change icon"
						title="Change icon"
						onClick={(e) => {
							// Safari does not focus a clicked button; the dialog returns
							// focus to whatever had it when it opened.
							e.currentTarget.focus();
							onOpenIcon();
						}}
						className={`${iconTileClass} ${palette.surface} ${palette.ink} group/tile relative transition-[box-shadow,translate] hover:-translate-y-px hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-reduce:transition-none motion-reduce:hover:translate-y-0`}
					>
						{icon}
						<span
							aria-hidden
							className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-pill border border-line bg-surface text-label shadow-sm transition-colors group-hover/tile:text-content"
						>
							<Pencil size={10} />
						</span>
					</button>
				) : (
					<div className={`${iconTileClass} ${palette.surface} ${palette.ink}`}>
						{icon}
					</div>
				)
			}
			editor={
				renaming ? (
					<form onSubmit={handleRenameSubmit} className="space-y-2">
						<label className="block">
							<span className="mb-1 block font-medium text-neutral-700 text-sm">
								Project name
							</span>
							<Input
								type="text"
								aria-label="Project name"
								value={nameDraft}
								onChange={(e) => onNameDraftChange(e.target.value)}
								onKeyDown={handleRenameKeyDown}
								variant="compact"
								className="w-full"
							/>
						</label>
						<div className="flex gap-2">
							<button
								type="button"
								onClick={onCancelRename}
								className="rounded-full px-3 py-1.5 text-neutral-600 text-sm hover:bg-neutral-100"
							>
								Cancel
							</button>
							<button
								type="submit"
								disabled={!nameDraft.trim()}
								className="bg-ink px-3 py-1.5 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed"
							>
								Save
							</button>
						</div>
					</form>
				) : undefined
			}
			meta={
				showHealth || items.length > 0 ? (
					<>
						{showHealth && <TrackerHealthPill overdue={overdue} />}
						{items.length > 0 && <TrackerProgressChip rollup={progress} />}
					</>
				) : undefined
			}
			actions={
				<>
					{canManage && (
						<button
							type="button"
							aria-label="Rename project"
							title="Rename project"
							onClick={onStartRename}
							className={iconButtonClass}
						>
							<Pencil size={16} aria-hidden />
						</button>
					)}
					<button
						type="button"
						aria-label="Project settings"
						title="Project settings"
						data-tour="settings"
						onClick={(e) => {
							e.currentTarget.focus();
							onOpenSettings();
						}}
						className={iconButtonClass}
					>
						<Settings size={16} aria-hidden />
					</button>
					<ArchiveProjectButton
						workspaceId={workspaceId}
						project={project}
						className={iconButtonClass}
					/>
					{project.canAppoint && (
						<button
							type="button"
							aria-label="Delete project"
							title="Delete project"
							onClick={(e) => {
								// The confirm dialog hands focus back here on Cancel.
								e.currentTarget.focus();
								onOpenDelete();
							}}
							className={dangerIconButtonClass}
						>
							<Trash2 size={16} aria-hidden />
						</button>
					)}
				</>
			}
		/>
	);
}
