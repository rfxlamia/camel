import { type RefObject, useId, useRef, useState } from "react";
import { api } from "../../api";
import { TrackerModalDialog } from "./TrackerModalDialog";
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
	const [error, setError] = useState<string | null>(null);

	const save = async () => {
		if (!preset || savingRef.current) return;
		savingRef.current = true;
		setSaving(true);
		setError(null);
		try {
			await api.updateTrackerProjectSettings(workspaceId, project.id, {
				version: project.version,
				sprintsEnabled: preset.sprintsEnabled,
				timeEstimatesEnabled: false,
			});
			onSaved();
			onClose();
		} catch {
			setError("Couldn't save these settings. Try again.");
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
									if (!savingRef.current) setPreset(option);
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
					? `We recommend ${preset.name}. It ${preset.sprintsEnabled ? "turns sprint planning on" : "leaves sprint planning off"} and time estimates off.`
					: "Pick an answer to see our recommendation."}
			</p>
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
					Use {preset?.name ?? "preset"}
				</button>
			</div>
		</TrackerModalDialog>
	);
}
