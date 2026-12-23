/** Finish-to-start: the successor starts after the predecessor finishes. */
export interface DependencyLink {
	predecessorId: number;
	successorId: number;
}

/** Whether adding this link would let a task wait, directly or not, for itself. */
export function wouldCreateCycle(
	links: readonly DependencyLink[],
	predecessorId: number,
	successorId: number,
): boolean {
	const successors = new Map<number, number[]>();
	for (const link of links) {
		const known = successors.get(link.predecessorId);
		if (known) known.push(link.successorId);
		else successors.set(link.predecessorId, [link.successorId]);
	}
	const seen = new Set<number>();
	const pending = [successorId];
	for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
		if (id === predecessorId) return true;
		if (seen.has(id)) continue;
		seen.add(id);
		pending.push(...(successors.get(id) ?? []));
	}
	return false;
}
