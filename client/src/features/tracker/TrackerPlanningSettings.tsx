import { useId } from "react";
import type { TrackerProject } from "./trackerTypes";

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
export type PlanningSettingName = (typeof SETTINGS)[number]["name"];

interface Props {
	/** Absent settings are off. */
	values: Pick<TrackerProject, PlanningSettingName>;
	readOnly?: boolean;
	/** Only announced; the caller ignores changes while it saves. */
	busy: boolean;
	onChange: (name: PlanningSettingName, value: boolean) => void;
}

/** The optional planning settings of a project, one row each. */
export function TrackerPlanningSettings({
	values,
	readOnly = false,
	busy,
	onChange,
}: Props) {
	const id = useId();
	return (
		<ul className="mt-2 divide-y divide-line">
			{SETTINGS.map(({ name, label, help }) => {
				const on = values[name] ?? false;
				const helpId = `${id}-${name}`;
				return (
					<li key={name} className="flex min-h-11 items-center gap-3 py-2">
						<div className="min-w-0 flex-1">
							<label
								htmlFor={readOnly ? undefined : `${helpId}-box`}
								className="block font-medium text-sm"
							>
								{label}
							</label>
							<p id={helpId} className="text-muted text-sm">
								{help}
							</p>
						</div>
						{readOnly ? (
							<span className="font-medium text-sm">{on ? "On" : "Off"}</span>
						) : (
							<input
								id={`${helpId}-box`}
								type="checkbox"
								checked={on}
								aria-describedby={helpId}
								aria-disabled={busy}
								onChange={(event) => onChange(name, event.target.checked)}
								className="size-5 shrink-0 accent-primary-600 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
							/>
						)}
					</li>
				);
			})}
		</ul>
	);
}
