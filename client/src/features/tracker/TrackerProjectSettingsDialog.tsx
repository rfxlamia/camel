import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { ApiError, api } from "../../api";
import type { TrackerProject } from "./trackerTypes";

interface Props {
	workspaceId: number;
	project: TrackerProject;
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

	// Losing the right to manage removes the control that had focus.
	useEffect(() => {
		if (!canManage) closeRef.current?.focus();
	}, [canManage]);

	const close = () => {
		if (!savingRef.current) onClose();
	};

	const save = async (name: SettingName, value: boolean) => {
		if (savingRef.current) return;
		savingRef.current = true;
		setSaving(true);
		setError(null);
		try {
			onUpdated(
				await api.updateTrackerProjectSettings(workspaceId, project.id, {
					version: project.version,
					[name]: value,
				}),
			);
		} catch (err) {
			// Refused or outdated: what is on screen is wrong, so load it again.
			if (err instanceof ApiError && [403, 404, 409].includes(err.status)) {
				setError(
					err.status === 409
						? "Someone else updated this project first. These are the latest settings."
						: err.message,
				);
				await onReload();
			} else {
				setError(
					"Couldn't save this setting. Check your connection and try again.",
				);
			}
		} finally {
			savingRef.current = false;
			setSaving(false);
		}
	};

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
									onChange={(event) => void save(name, event.target.checked)}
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
			{error && (
				<p role="alert" className="mt-3 font-medium text-error-900 text-sm">
					{error}
				</p>
			)}
		</dialog>
	);
}
