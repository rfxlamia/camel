import { afterEach, describe, expect, it, vi } from "vitest";
import {
	isOwnCardVersion,
	newestCardVersion,
	noteCardWrite,
	resetCardVersions,
	writeWithCardVersion,
} from "./cardVersionRegistry";

describe("cardVersionRegistry", () => {
	afterEach(() => resetCardVersions());

	it("moves a version along this client's own writes", () => {
		noteCardWrite(1, 6, 7);
		noteCardWrite(1, 7, 8);
		expect(newestCardVersion(1, 6)).toBe(8);
		expect(newestCardVersion(1, 7)).toBe(8);
		expect(newestCardVersion(1, 8)).toBe(8);
	});

	it("never skips a version someone else made (a stale draft keeps its 409)", () => {
		// The panel holds 5; a teammate made 6; our checklist write went 6 → 7.
		noteCardWrite(1, 6, 7);
		expect(newestCardVersion(1, 5)).toBe(5);
	});

	it("keeps cards apart and ignores odd replies", () => {
		noteCardWrite(1, 2, 3);
		noteCardWrite(2, 2, Number.NaN);
		noteCardWrite(2, 4, 4);
		expect(newestCardVersion(2, 2)).toBe(2);
		expect(newestCardVersion(2, 4)).toBe(4);
		expect(newestCardVersion(2, undefined)).toBeUndefined();
	});

	it("knows which versions this client produced", () => {
		noteCardWrite(1, 6, 7);
		expect(isOwnCardVersion(1, 7)).toBe(true);
		expect(isOwnCardVersion(1, 6)).toBe(false);
		expect(isOwnCardVersion(2, 7)).toBe(false);
	});

	it("sends the chained version and records the answer", async () => {
		noteCardWrite(1, 6, 7);
		const write = vi.fn(async (version: number | undefined) => ({
			version: (version ?? 0) + 1,
		}));
		await writeWithCardVersion(1, 6, write);
		expect(write).toHaveBeenCalledWith(7);
		expect(newestCardVersion(1, 6)).toBe(8);
	});

	it("records nothing when the write fails", async () => {
		await expect(
			writeWithCardVersion(1, 6, async () => {
				throw new Error("409");
			}),
		).rejects.toThrow();
		expect(newestCardVersion(1, 6)).toBe(6);
	});
});
