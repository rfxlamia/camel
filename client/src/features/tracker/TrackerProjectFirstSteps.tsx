import { type RefObject, useId } from "react";
import {
	primaryButtonClass,
	secondaryButtonClass,
} from "./trackerDialogButtons";
import type { ProjectPreset } from "./trackerProjectPresets";

interface Props {
	preset: ProjectPreset;
	openRef: RefObject<HTMLButtonElement | null>;
	onOpen: () => void;
	/** Opens the project and starts its tour. */
	onTour: () => void;
	onDone: () => void;
}

/** What to do first in a project that starts from `preset`. */
export function TrackerProjectFirstSteps({
	preset,
	openRef,
	onOpen,
	onTour,
	onDone,
}: Props) {
	const stepsId = useId();
	return (
		<>
			<div id={stepsId} className="mt-1 text-sm">
				<p>Good first steps for {preset.name}:</p>
				<ol className="mt-2 list-decimal space-y-2 pl-5">
					{preset.steps.map((step) => (
						<li key={step}>{step}</li>
					))}
				</ol>
			</div>
			<p className="mt-3 text-muted text-sm">
				Board, List and Timeline are all there whenever you need them.
			</p>
			<div className="mt-4 flex flex-wrap justify-end gap-2">
				<button type="button" onClick={onDone} className={secondaryButtonClass}>
					Done
				</button>
				<button type="button" onClick={onTour} className={secondaryButtonClass}>
					Take the tour
				</button>
				<button
					ref={openRef}
					type="button"
					aria-describedby={stepsId}
					onClick={onOpen}
					className={primaryButtonClass}
				>
					Open project
				</button>
			</div>
		</>
	);
}
