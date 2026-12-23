import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
	type DependencyLink,
	wouldCreateCycle,
} from "./tracker-dependency-graph.js";

const NODES = 7;
const node = fc.integer({ min: 1, max: NODES });
const candidates = fc.array(fc.tuple(node, node), { maxLength: 40 });

/** Kahn's algorithm, independent of the function under test. */
function isAcyclic(links: DependencyLink[]): boolean {
	let left = Array.from({ length: NODES }, (_, i) => i + 1);
	let rest = links;
	for (;;) {
		const free = left.filter((n) => !rest.some((l) => l.successorId === n));
		if (free.length === 0) return left.length === 0;
		left = left.filter((n) => !free.includes(n));
		rest = rest.filter((l) => !free.includes(l.predecessorId));
	}
}

describe("wouldCreateCycle properties", () => {
	it("refuses exactly the links that would make the graph cyclic", () => {
		fc.assert(
			fc.property(candidates, (pairs) => {
				const links: DependencyLink[] = [];
				for (const [predecessorId, successorId] of pairs) {
					const next = { predecessorId, successorId };
					const refused = wouldCreateCycle(links, predecessorId, successorId);
					expect(refused).toBe(!isAcyclic([...links, next]));
					if (!refused) links.push(next);
				}
			}),
		);
	});
});
