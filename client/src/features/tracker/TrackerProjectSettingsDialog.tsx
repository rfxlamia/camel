import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { ModalDialog } from "../../shared/ModalDialog";
import { ToastHost } from "../../shared/Toast";
import type { Column, WorkspaceMember } from "../../types";
import { useBoard } from "../board";
import { ProjectWorkflowBar } from "./ProjectWorkflowBar";
import { failureStatus, projectSaveError } from "./projectSaveError";
import type { ProjectView } from "./projectViewPrefs";
import { TrackerDefaultViewSetting } from "./TrackerDefaultViewSetting";
import {
	type PlanningSettingName,
	TrackerPlanningSettings,
} from "./TrackerPlanningSettings";
import { TrackerProjectManagersSection } from "./TrackerProjectManagersSection";
import type { TrackerAuxiliaryLoadState } from "./trackerAuxiliaryState";
import { secondaryButtonClass } from "./trackerDialogButtons";
import type { TrackerProject } from "./trackerTypes";

interface Props {
	workspaceId: number;
	project: TrackerProject;
	members?: WorkspaceMember[];
	membersLoadState?: TrackerAuxiliaryLoadState;
	onUpdated: (project: TrackerProject) => void;
	onReload: () => Promise<unknown>;
	onStartTour: () => void;
	onClose: () => void;
}

/** Planning settings of one project; read-only for people who cannot manage. */
export default function TrackerProjectSettingsDialog({
	workspaceId,
	project,
	members,
	membersLoadState,
	onUpdated,
	onReload,
	onStartTour,
	onClose,
}: Props) {
	const savingRef = useRef(false);
	const [saving, setSaving] = useState(false);
	// Shown in here, not as a toast: the page behind a modal dialog is inert.
	const [error, setError] = useState<string | null>(null);
	const [status, setStatus] = useState("");
	const canManage = project.canManage ?? false;

	/** Runs one change at a time; true when it was saved. */
	const run = async (action: () => Promise<void>, failure: string) => {
		if (savingRef.current) return false;
		savingRef.current = true;
		setSaving(true);
		setError(null);
		setStatus("");
		try {
			await action();
			return true;
		} catch (err) {
			setError(
				projectSaveError(
					err,
					failure,
					"Someone else updated this project first. These are the latest settings.",
				),
			);
			// Refused or outdated: what is on screen is wrong, so load it again.
			if ([403, 404, 409].includes(failureStatus(err))) await onReload();
			return false;
		} finally {
			savingRef.current = false;
			setSaving(false);
		}
	};

	const saveSetting = (
		change: Partial<Record<PlanningSettingName, boolean>> & {
			defaultView?: ProjectView;
		},
	) =>
		run(async () => {
			onUpdated(
				await api.updateTrackerProjectSettings(workspaceId, project.id, {
					version: project.version,
					...change,
				}),
			);
		}, "Couldn't save this setting.");

	const setManager = (userId: number, wanted: boolean) =>
		run(async () => {
			await (wanted
				? api.addTrackerProjectManager(workspaceId, project.id, userId)
				: api.removeTrackerProjectManager(workspaceId, project.id, userId));
			// Reload instead of merging the answer into a project that a live
			// update may have replaced meanwhile.
			await onReload();
		}, "Couldn't change the managers.");

	return (
		<ModalDialog title="Project settings" busy={saving} onClose={onClose}>
			<ToastHost />
			<h3 className="mt-3 font-semibold text-sm">Planning</h3>
			<p className="mt-1 text-muted text-sm">
				Turning sprint planning off hides planned sprints and keeps them. Ended
				sprints stay on Planning. Turning time estimates off hides them and
				keeps them.
			</p>
			<TrackerPlanningSettings
				values={project}
				readOnly={!canManage}
				busy={saving}
				onChange={(name, value) => void saveSetting({ [name]: value })}
			/>
			<TrackerDefaultViewSetting
				value={project.defaultView}
				readOnly={!canManage}
				busy={saving}
				onChange={(defaultView) => void saveSetting({ defaultView })}
			/>
			{!canManage && (
				<p className="mt-2 text-muted text-sm">
					Only Owners, Admins and this project's managers can change these.
				</p>
			)}

			{canManage && (
				<BoardColumns
					key={project.id}
					workspaceId={workspaceId}
					project={project}
				/>
			)}
			<TrackerProjectManagersSection
				managers={project.managers ?? []}
				canAppoint={project.canAppoint ?? false}
				members={members}
				membersLoadState={membersLoadState}
				saving={saving}
				onSetManager={setManager}
				onDone={setStatus}
			/>

			<p role="status" className="mt-3 text-muted text-sm empty:mt-0">
				{status}
			</p>
			{error && (
				<p role="alert" className="mt-3 font-medium text-error-900 text-sm">
					{error}
				</p>
			)}
			<div className="mt-4 border-line border-t pt-4">
				<button
					type="button"
					aria-disabled={saving}
					onClick={() => {
						if (!savingRef.current) onStartTour();
					}}
					className={secondaryButtonClass}
				>
					Take the tour
				</button>
			</div>
		</ModalDialog>
	);
}

// Board context can be scoped to the workspace when Settings opens from another tab.
function BoardColumns({
	workspaceId,
	project,
}: Pick<Props, "workspaceId" | "project">) {
	const { refresh } = useBoard();
	const [columns, setColumns] = useState<Column[] | null>(null);
	const [failed, setFailed] = useState(false);
	const [revision, setRevision] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: reload after the workflow changes
	useEffect(() => {
		let active = true;
		async function load() {
			try {
				const board = await api.getBoard(workspaceId, {
					projectId: project.id,
				});
				if (active) setColumns(board.columns);
			} catch {
				if (active) setFailed(true);
			}
		}
		void load();
		return () => {
			active = false;
		};
	}, [workspaceId, project.id, revision]);
	function reload() {
		setFailed(false);
		setColumns(null);
		setRevision((n) => n + 1);
	}
	return (
		<section className="mt-4 border-line border-t pt-3">
			<h3 className="font-semibold text-sm">Board columns</h3>
			{failed ? (
				<p className="text-sm text-muted">
					Couldn't load columns.{" "}
					<button type="button" className="underline" onClick={reload}>
						Retry
					</button>
				</p>
			) : columns === null ? (
				<p className="text-sm text-muted">Loading columns…</p>
			) : columns.length === 0 ? (
				<p className="text-muted text-sm">Set up workspace columns in Tasks.</p>
			) : (
				<ProjectWorkflowBar
					project={project}
					columns={columns}
					onChanged={() => {
						reload();
						void refresh();
					}}
				/>
			)}
		</section>
	);
}
