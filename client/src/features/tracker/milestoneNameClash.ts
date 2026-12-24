/** Phase names are unique per project, ignoring case and surrounding spaces. */
const keyOf = (name: string) => name.trim().toLowerCase();

/**
 * The rows whose name is empty, matches a phase the project already has, or
 * matches another row. The server stays the authority (it answers 409).
 */
export function nameClashes(
	rows: Array<{ id: number; name: string }>,
	phaseNames: string[],
): Set<number> {
	const taken = new Set(phaseNames.map(keyOf));
	const counts = new Map<string, number>();
	for (const row of rows) {
		counts.set(keyOf(row.name), (counts.get(keyOf(row.name)) ?? 0) + 1);
	}
	return new Set(
		rows
			.filter((row) => {
				const key = keyOf(row.name);
				return key === "" || taken.has(key) || (counts.get(key) ?? 0) > 1;
			})
			.map((row) => row.id),
	);
}
