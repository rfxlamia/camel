import { type RefObject, useId, useRef, useState } from "react";
import { api } from "../../api";
import { failureStatus, projectSaveError } from "./projectSaveError";
import { TrackerModalDialog } from "./TrackerModalDialog";
import { TrackerPlanningSettings } from "./TrackerPlanningSettings";
import { PROJECT_PRESETS, type ProjectPreset } from "./trackerProjectPresets";
import type { TrackerProject } from "./trackerTypes";

interface Props {
	workspaceId: number;
	/** The project that was just created. */
	project: TrackerProject;
	returnFocusRef: RefObject<HTMLElement | null>;
	onSaved: () => void;
	onClose: () => void;
}

const FAILURE = "Couldn't save these settings.";
const GONE = "This project no longer exists.";
const CONFLICT =
	"Someone else updated this project first. Saving again applies the settings shown here.";

const ALL_OFF = { sprintsEnabled: false, timeEstimatesEnabled: false };
/** A preset never starts with time estimates on. */
const presetSettings = ({ sprintsEnabled }: ProjectPreset) => ({
	...ALL_OFF,
	sprintsEnabled,
});

const buttonBase =
	"rounded-full px-4 py-2 font-semibold text-sm shadow-sm focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 disabled:bg-subtle disabled:text-disabled disabled:shadow-none any-pointer-coarse:min-h-11";

/** Optional question after a project is created; skipping changes nothing. */
export default function TrackerProjectPresetDialog({
	workspaceId,
	project,
	returnFocusRef,
	onSaved,
	onClose,
}: Props) {
	const radioName = useId();
	const firstAnswerRef = useRef<HTMLInputElement>(null);
	const savingRef = useRef(false);
	const [saving, setSaving] = useState(false);
	const [preset, setPreset] = useState<ProjectPreset | null>(null);
	const [settings, setSettings] = useState(ALL_OFF);
	const versionRef = useRef(project.version);
	const [error, setError] = useState<string | null>(null);

	const customized =
		preset !== null &&
		(settings.sprintsEnabled !== preset.sprintsEnabled ||
			settings.timeEstimatesEnabled);

	/** Explains a refused save; after a conflict the next try uses the latest version. */
	const explain = async (err: unknown): Promise<string> => {
		const status = failureStatus(err);
		if (status === 404) return GONE;
		if (status === 409) {
			try {
				const projects = await api.listTrackerProjects(workspaceId);
				const latest = projects.find((p) => p.id === project.id);
				if (!latest) return GONE;
				versionRef.current = latest.version;
			} catch {
				// Still stale: the next try is refused again and reloads again.
			}
		}
		return projectSaveError(err, FAILURE, CONFLICT);
	};

	const save = async () => {
		if (!preset || savingRef.current) return;
		savingRef.current = true;
		setSaving(true);
		setError(null);
		try {
			await api.updateTrackerProjectSettings(workspaceId, project.id, {
				version: versionRef.current,
				...settings,
			});
			onSaved();
			onClose();
		} catch (err) {
			setError(await explain(err));
		} finally {
			savingRef.current = false;
			setSaving(false);
		}
	};

	return (
		<TrackerModalDialog
			title="How does your team work?"
			busy={saving}
			onClose={onClose}
			initialFocusRef={firstAnswerRef}
			returnFocusRef={returnFocusRef}
		>
			<p className="mt-1 text-muted text-sm">
				Your project is ready. Pick an answer to choose its starting settings,
				or skip this.
			</p>
			<fieldset className="mt-3 min-w-0">
				<legend className="sr-only">How your team works</legend>
				<div className="grid gap-2">
					{PROJECT_PRESETS.map((option, index) => (
						<label
							key={option.id}
							className="flex min-h-11 items-center gap-3 rounded-md border border-line bg-surface px-3 py-2 font-medium text-label text-sm has-checked:border-focus has-checked:bg-selected has-checked:text-selected-text has-focus-visible:outline-2 has-focus-visible:outline-focus has-focus-visible:outline-offset-2"
						>
							<input
								ref={index === 0 ? firstAnswerRef : undefined}
								type="radio"
								name={radioName}
								value={option.id}
								checked={preset?.id === option.id}
								aria-disabled={saving}
								onChange={() => {
									if (savingRef.current) return;
									setPreset(option);
									setSettings(presetSettings(option));
								}}
								className="size-4 shrink-0 accent-action"
							/>
							{option.answer}
						</label>
					))}
				</div>
			</fieldset>

			<p aria-live="polite" className="mt-3 text-sm">
				{preset
					? `We recommend ${preset.name}. It ${preset.sprintsEnabled ? "turns sprint planning on" : "leaves sprint planning off"} and time estimates off. You can change both below.`
					: "Pick an answer to see our recommendation."}
			</p>
			{preset && (
				<TrackerPlanningSettings
					values={settings}
					busy={saving}
					onChange={(name, value) => {
						if (savingRef.current) return;
						setSettings((prev) => ({ ...prev, [name]: value }));
					}}
				/>
			)}
			<p className="mt-1 text-muted text-sm">
				Sprints and estimates are still being built, so this only saves your
				team's choice. You can change it in Project settings.
			</p>

			{error && (
				<p role="alert" className="mt-3 font-medium text-error-900 text-sm">
					{error}
				</p>
			)}
			<div className="mt-4 flex flex-wrap justify-end gap-2">
				<button
					type="button"
					aria-disabled={saving}
					onClick={() => {
						if (!savingRef.current) onClose();
					}}
					className={`${buttonBase} border border-line bg-secondary text-content hover:bg-subtle`}
				>
					Skip
				</button>
				<button
					type="button"
					disabled={!preset}
					aria-disabled={saving}
					onClick={() => void save()}
					className={`${buttonBase} bg-action text-on-action hover:bg-action-hover aria-disabled:cursor-not-allowed`}
				>
					{customized ? "Save settings" : `Use ${preset?.name ?? "preset"}`}
				</button>
			</div>
		</TrackerModalDialog>
	);
}
