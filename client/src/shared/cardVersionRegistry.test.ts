import { afterEach, describe, expect, it } from "vitest";
import {
	latestCardVersion,
	newestCardVersion,
	noteCardVersion,
	resetCardVersions,
} from "./cardVersionRegistry";

describe("cardVersionRegistry", () => {
	afterEach(() => resetCardVersions());

	it("keeps the highest version noted per card", () => {
		noteCardVersion(1, 5);
		noteCardVersion(1, 3);
		noteCardVersion(2, 9);
		expect(latestCardVersion(1)).toBe(5);
		expect(latestCardVersion(2)).toBe(9);
	});

	it("ignores a version that is not a finite number", () => {
		noteCardVersion(1, Number.NaN);
		expect(latestCardVersion(1)).toBeUndefined();
	});

	it("returns the newer of the given and the noted version", () => {
		expect(newestCardVersion(1, 4)).toBe(4);
		noteCardVersion(1, 6);
		expect(newestCardVersion(1, 4)).toBe(6);
		expect(newestCardVersion(1, 8)).toBe(8);
		expect(newestCardVersion(1, undefined)).toBe(6);
		expect(newestCardVersion(2, undefined)).toBeUndefined();
	});
});
