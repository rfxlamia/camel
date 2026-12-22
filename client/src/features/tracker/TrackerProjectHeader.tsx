import { MoreHorizontal, Pencil } from "lucide-react";
import { type FormEvent, type KeyboardEvent, useEffect, useRef } from "react";
import { PageHeaderPortal } from "../../layout/pageHeaderSlot";
import { isProjectOverdue, rollup } from "../../shared/trackerRollup";
import { Input } from "../../shared/ui";
import type { TrackerItem, TrackerProject } from "../../types";
import { TrackerHealthPill } from "./TrackerHealthPill";
import { TrackerProgressChip } from "./TrackerProgressBar";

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
	const menuButtonRef = useRef<HTMLButtonElement>(null);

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
				<>
					<TrackerHealthPill overdue={isProjectOverdue(project, items)} />
					<TrackerProgressChip rollup={rollup(items)} />
				</>
			}
			actions={
				<>
					<button
						type="button"
						aria-label="Rename project"
						onClick={onStartRename}
						className="flex h-7 w-7 items-center justify-center rounded-md text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					>
						<Pencil size={14} aria-hidden />
					</button>
					<div ref={menuRef} className="relative">
						<button
							ref={menuButtonRef}
							type="button"
							aria-label="Project menu"
							aria-haspopup="menu"
							aria-expanded={menuOpen}
							onClick={() => onMenuOpenChange(!menuOpen)}
							className="flex h-7 w-7 items-center justify-center rounded-md text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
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
										onOpenIcon();
									}}
									className="w-full px-3 py-1.5 text-left text-neutral-700 text-sm hover:bg-neutral-100"
								>
									Change icon
								</button>
								<button
									type="button"
									role="menuitem"
									onClick={() => {
										// The menu item is about to unmount; the dialog hands
										// focus back to whatever has it when it opens.
										menuButtonRef.current?.focus();
										onMenuOpenChange(false);
										onOpenSettings();
									}}
									className="w-full px-3 py-1.5 text-left text-neutral-700 text-sm hover:bg-neutral-100"
								>
									Project settings
								</button>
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
