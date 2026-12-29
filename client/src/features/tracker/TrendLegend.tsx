import { CHART_COLORS, stripedSwatch } from "./trackerChart";

const swatch = "inline-block h-3 w-3 shrink-0";
const color = CHART_COLORS.completed;

/** Solid for a sprint that ran to the end, striped for one that ended early. */
export function TrendLegend() {
	return (
		<ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
			<li className="flex items-center gap-1.5">
				<span
					aria-hidden="true"
					className={swatch}
					style={{ background: color }}
				/>
				Ran to the end, solid
			</li>
			<li className="flex items-center gap-1.5">
				<span
					aria-hidden="true"
					className={swatch}
					style={stripedSwatch(color)}
				/>
				Ended early, striped
			</li>
		</ul>
	);
}
