import { FormField, Select } from "../../shared/ui";
import {
	PROJECT_VIEW_OPTIONS,
	type ProjectView,
	parseProjectView,
} from "./projectViewPrefs";

interface Props {
	/** The stored shared default; absent means List. */
	value: string | undefined;
	readOnly: boolean;
	/** Only announced; the caller ignores changes while it saves. */
	busy: boolean;
	onChange: (view: ProjectView) => void;
}

const HELP =
	"Used the first time someone opens this project. After that their own last view applies.";

/** The view a project opens on for someone without one of their own (#471). */
export function TrackerDefaultViewSetting({
	value,
	readOnly,
	busy,
	onChange,
}: Props) {
	const saved = parseProjectView(value);
	const view = !saved || saved === "list" ? "planning" : saved;

	if (readOnly) {
		return (
			<div className="border-line border-t py-2">
				<div className="flex items-center gap-3">
					<span className="flex-1 font-medium text-sm">Default view</span>
					<span className="font-medium text-sm">
						{PROJECT_VIEW_OPTIONS.find((o) => o.value === view)?.label}
					</span>
				</div>
				<p className="text-muted text-sm">{HELP}</p>
			</div>
		);
	}

	return (
		<FormField
			id="project-default-view"
			label="Default view"
			hint={HELP}
			className="border-line border-t pt-3"
		>
			{(field) => (
				<Select
					{...field}
					aria-disabled={busy}
					value={view}
					onChange={(event) => {
						const next = parseProjectView(event.target.value);
						if (next) onChange(next);
					}}
				>
					{PROJECT_VIEW_OPTIONS.map(({ value, label }) => (
						<option key={value} value={value}>
							{label}
						</option>
					))}
				</Select>
			)}
		</FormField>
	);
}
