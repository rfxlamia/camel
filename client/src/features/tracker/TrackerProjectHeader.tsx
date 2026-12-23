import { Folder, MoreHorizontal, Pencil, Settings } from "lucide-react";
import { type FormEvent, type KeyboardEvent, useEffect, useRef } from "react";
import { PageHeaderPortal } from "../../layout/pageHeaderSlot";
import { ProjectIcon } from "../../shared/ProjectIcon";
import { getTrackerPalette } from "../../shared/trackerPalette";
import { isProjectOverdue, rollup } from "../../shared/trackerRollup";
import { Input } from "../../shared/ui";
import type { TrackerItem, TrackerProject } from "../../types";
import { TrackerHealthPill } from "./TrackerHealthPill";
import { TrackerProgressChip } from "./TrackerProgressBar";

/** Rename, settings and the menu share one quiet icon-button look. */
const iconButtonClass =
	"grid size-8 shrink-0 place-items-center rounded-md text-label transition-[background-color,color,scale] duration-150 ease-out hover:bg-subtle hover:text-content active:scale-[.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus any-pointer-coarse:size-11";

interface Props {
	project: TrackerProject;
	items: TrackerItem[];
	renaming: boolean;
	nameDraft: string;
	menuOpen: boolean;
	onStartRename: () => void;
	onCancelRename: () => void;
	onSaveRename: () => void | Promise<void>;
	onNameDraftChange: (value: string) => void;
	onMenuOpenChange: (open: boolean) => void;
	onOpenDelete: () => void;
	onOpenIcon: () => void;
	onOpenSettings: () => void;
}

export default function TrackerProjectHeader({
	project,
	items,
	renaming,
	nameDraft,
	menuOpen,
	onStartRename,
	onCancelRename,
	onSaveRename,
	onNameDraftChange,
	onMenuOpenChange,
	onOpenDelete,
	onOpenIcon,
	onOpenSettings,
}: Props) {
	const menuRef = useRef<HTMLDivElement>(null);
	const palette = getTrackerPalette(project.id);
	const overdue = isProjectOverdue(project, items);
	const progress = rollup(items);
	// As on the project card: "On track" only with active work to judge;
	// an overdue phase shows even when the project has no tasks.
	const showHealth = progress.kind === "percent" || overdue;

	useEffect(() => {
		if (!menuOpen) return;
		const handlePointerDown = (e: MouseEvent) => {
			if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
				onMenuOpenChange(false);
			}
		};
		document.addEventListener("mousedown", handlePointerDown);
		return () => document.removeEventListener("mousedown", handlePointerDown);
	}, [menuOpen, onMenuOpenChange]);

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
				<button
					type="button"
					aria-label="Change icon"
					title="Change icon"
					onClick={(e) => {
						// Safari does not focus a clicked button; the dialog returns
						// focus to whatever had it when it opened.
						e.currentTarget.focus();
						onMenuOpenChange(false);
						onOpenIcon();
					}}
					className={`group/tile relative grid size-12 shrink-0 place-items-center rounded-md transition-[box-shadow,translate] hover:-translate-y-px hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-reduce:transition-none motion-reduce:hover:translate-y-0 md:size-13 ${palette.surface} ${palette.ink}`}
				>
					<ProjectIcon
						name={project.icon}
						size={24}
						fallback={<Folder size={24} aria-hidden />}
					/>
					<span
						aria-hidden
						className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-pill border border-line bg-surface text-label shadow-sm transition-colors group-hover/tile:text-content"
					>
						<Pencil size={10} />
					</span>
				</button>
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
					<button
						type="button"
						aria-label="Rename project"
						title="Rename project"
						onClick={onStartRename}
						className={iconButtonClass}
					>
						<Pencil size={16} aria-hidden />
					</button>
					<button
						type="button"
						aria-label="Project settings"
						title="Project settings"
						onClick={(e) => {
							e.currentTarget.focus();
							onMenuOpenChange(false);
							onOpenSettings();
						}}
						className={iconButtonClass}
					>
						<Settings size={16} aria-hidden />
					</button>
					<div ref={menuRef} className="relative">
						<button
							type="button"
							aria-label="Project menu"
							title="Project menu"
							aria-haspopup="menu"
							aria-expanded={menuOpen}
							onClick={() => onMenuOpenChange(!menuOpen)}
							className={iconButtonClass}
						>
							<MoreHorizontal size={16} aria-hidden />
						</button>
						{menuOpen && (
							<div
								role="menu"
								className="absolute top-full right-0 z-30 mt-1 min-w-[10rem] rounded-lg border border-neutral-200 bg-white py-1 shadow-lg"
							>
								<button
									type="button"
									role="menuitem"
									onClick={() => {
										onMenuOpenChange(false);
										onOpenDelete();
									}}
									className="w-full px-3 py-1.5 text-left text-error-900 text-sm hover:bg-neutral-100"
								>
									Delete project
								</button>
							</div>
						)}
					</div>
				</>
			}
		/>
	);
}
