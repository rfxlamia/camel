import { formatEstimate, formatMinutes } from "./estimateTime";
import type { EstimateFigures, TimeSource } from "./trackerTypes";

interface PartChange {
	name: string;
	from: number | null;
	to: number | null;
}

/** What the server records for one part, for dividing and for switching. */
type EstimateChange =
	| PartChange
	| { divided: number; parts: PartChange[] }
	| { source: TimeSource; from: EstimateFigures; to: EstimateFigures };

function describePart({ name, from, to }: PartChange): string | null {
	const whose = `${name}'s estimate`;
	if (from !== null && to !== null)
		return `changed ${whose} from ${formatMinutes(from)} to ${formatMinutes(to)}`;
	if (to !== null) return `set ${whose} to ${formatMinutes(to)}`;
	return from !== null ? `cleared ${whose} of ${formatMinutes(from)}` : null;
}

const describeShare = ({ name, from, to }: PartChange) =>
	from === null
		? `${name} ${formatMinutes(to ?? 0)}`
		: `${name} from ${formatMinutes(from)} to ${formatMinutes(to ?? 0)}`;

/** What an activity says about an estimate, or null when it says nothing. */
export function describeEstimateChange(
	payload: Record<string, unknown> | null | undefined,
): string | null {
	const change = payload?.estimate as EstimateChange | null | undefined;
	if (!change) return null;
	if ("divided" in change)
		return `divided ${formatMinutes(change.divided)} equally: ${change.parts.map(describeShare).join(", ")}`;
	if ("source" in change) {
		const [from, to] = [change.from, change.to].map(formatEstimate);
		return change.source === "subtasks"
			? `switched the estimate from its assignees (${from}) to its Subtasks (${to})`
			: `switched the estimate from its Subtasks (${from}) to its assignees (${to})`;
	}
	return describePart(change);
}
