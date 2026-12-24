import { formatMinutes } from "./estimateTime";

const time = (value: unknown) =>
	typeof value === "number" ? formatMinutes(value) : null;

/** What an activity says about someone's estimate, or null when it is not one. */
export function describeEstimateChange(
	payload: Record<string, unknown> | null | undefined,
): string | null {
	const change = payload?.estimate as
		| { name?: unknown; from?: unknown; to?: unknown }
		| null
		| undefined;
	if (typeof change?.name !== "string") return null;
	const whose = `${change.name}'s estimate`;
	const from = time(change.from);
	const to = time(change.to);
	if (from && to) return `changed ${whose} from ${from} to ${to}`;
	if (to) return `set ${whose} to ${to}`;
	return from ? `cleared ${whose} of ${from}` : null;
}
