import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { ApiError, api } from "../../api";
import type { WorkspaceMember } from "../../types";
import { TrackerProjectManagersSection } from "./TrackerProjectManagersSection";
import type { TrackerAuxiliaryLoadState } from "./trackerAuxiliaryState";
import type { TrackerProject } from "./trackerTypes";

interface Props {
	workspaceId: number;
	project: TrackerProject;
	members?: WorkspaceMember[];
	membersLoadState?: TrackerAuxiliaryLoadState;
	onUpdated: (project: TrackerProject) => void;
	onReload: () => Promise<unknown>;
	onClose: () => void;
}

const SETTINGS = [
	{
		name: "sprintsEnabled",
		label: "Sprint planning",
		help: "Plan this project's tasks in short cycles.",
	},
	{
		name: "timeEstimatesEnabled",
		label: "Time estimates",
		help: "Estimate tasks in hours and minutes.",
	},
] as const;
type SettingName = (typeof SETTINGS)[number]["name"];

/** Planning settings of one project; read-only for people who cannot manage. */
export default function TrackerProjectSettingsDialog({
	workspaceId,
	project,
	members,
	membersLoadState,
	onUpdated,
	onReload,
	onClose,
}: Props) {
	const id = useId();
	const dialogRef = useRef<HTMLDialogElement>(null);
	const closeRef = useRef<HTMLButtonElement>(null);
	const savingRef = useRef(false);
	const [saving, setSaving] = useState(false);
	// Shown in here, not as a toast: the page behind a modal dialog is inert.
	const [error, setError] = useState<string | null>(null);
	const [status, setStatus] = useState("");
	const canManage = project.canManage ?? false;

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;
		const opener = document.activeElement;
		dialog.showModal();
		closeRef.current?.focus();
		return () => {
			const active = document.activeElement;
			const restoreFocus = active === document.body || dialog.contains(active);
			dialog.close();
			if (restoreFocus && opener instanceof HTMLElement && opener.isConnected) {
				opener.focus();
			}
		};
	}, []);

	// A save or a live update can remove the control that had focus.
	useEffect(() => {
		if (document.activeElement === document.body) closeRef.current?.focus();
	});

	const close = () => {
		if (!savingRef.current) onClose();
	};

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
			const status = err instanceof ApiError ? err.status : 0;
			if (status === 0) {
				setError(`${failure} Check your connection and try again.`);
			} else if (status >= 500) {
				setError(`${failure} Try again.`);
			} else {
				setError(
					status === 409
						? "Someone else updated this project first. These are the latest settings."
						: (err as ApiError).message,
				);
			}
			// Refused or outdated: what is on screen is wrong, so load it again.
			if ([403, 404, 409].includes(status)) await onReload();
			return false;
		} finally {
			savingRef.current = false;
			setSaving(false);
		}
	};

	const saveSetting = (name: SettingName, value: boolean) =>
		run(async () => {
			onUpdated(
				await api.updateTrackerProjectSettings(workspaceId, project.id, {
					version: project.version,
					[name]: value,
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
		<dialog
			ref={dialogRef}
			aria-modal="true"
			aria-labelledby={`${id}-title`}
			aria-busy={saving}
			onCancel={(event) => {
				event.preventDefault();
				close();
			}}
			onKeyDown={(event) => {
				if (event.key !== "Escape") return;
				event.preventDefault();
				event.stopPropagation();
				close();
			}}
			onClose={(event) => {
				// Browsers can force a modal shut, for example with the back gesture.
				if (!event.currentTarget.open) onClose();
			}}
			className="m-auto w-11/12 max-w-md rounded-xl border border-line bg-elevated p-4 text-content shadow-lg backdrop:bg-body/40"
		>
			<div className="flex items-center justify-between gap-3">
				<h2 id={`${id}-title`} className="font-semibold text-base">
					Project settings
				</h2>
				<button
					ref={closeRef}
					type="button"
					onClick={close}
					aria-label="Close"
					className="rounded-md p-1.5 text-muted transition-colors hover:bg-subtle focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
				>
					<X size={18} aria-hidden />
				</button>
			</div>

			<h3 className="mt-3 font-semibold text-sm">Planning</h3>
			<p className="mt-1 text-muted text-sm">
				Sprints and estimates are still being built. For now this only saves
				your team's choice, and tasks stay as they are.
			</p>
			<ul className="mt-2 divide-y divide-line">
				{SETTINGS.map(({ name, label, help }) => {
					const on = project[name] ?? false;
					const helpId = `${id}-${name}`;
					return (
						<li key={name} className="flex min-h-11 items-center gap-3 py-2">
							<div className="min-w-0 flex-1">
								<label
									htmlFor={canManage ? `${helpId}-box` : undefined}
									className="block font-medium text-sm"
								>
									{label}
								</label>
								<p id={helpId} className="text-muted text-sm">
									{help}
								</p>
							</div>
							{canManage ? (
								<input
									id={`${helpId}-box`}
									type="checkbox"
									checked={on}
									aria-describedby={helpId}
									aria-disabled={saving}
									onChange={(event) =>
										void saveSetting(name, event.target.checked)
									}
									className="size-5 shrink-0 accent-primary-600 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
								/>
							) : (
								<span className="font-medium text-sm">{on ? "On" : "Off"}</span>
							)}
						</li>
					);
				})}
			</ul>
			{!canManage && (
				<p className="mt-2 text-muted text-sm">
					Only Owners, Admins and this project's managers can change these.
				</p>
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
		</dialog>
	);
}
