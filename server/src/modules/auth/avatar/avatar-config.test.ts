import { describe, expect, it } from "vitest";
import {
	AVATAR_BG_COUNT,
	AVATAR_PART_COUNTS,
	avatarConfigSchema,
	parseStoredAvatarConfig,
} from "./avatar-config.js";

const valid = {
	v: 1,
	face: 1,
	hair: 2,
	eyes: 1,
	mouth: 1,
	outfit: 1,
	accessory: 1,
	facialHair: 1,
	bg: 0,
};

describe("avatar config", () => {
	it("counts come from the vendored parts", () => {
		expect(AVATAR_PART_COUNTS).toEqual({
			face: 8,
			hair: 33,
			eyes: 6,
			mouth: 10,
			outfit: 25,
			accessory: 11,
			facialHair: 9,
		});
		expect(AVATAR_BG_COUNT).toBe(7);
	});

	it("accepts a config inside the bounds", () => {
		expect(avatarConfigSchema.safeParse(valid).success).toBe(true);
		const max = {
			...valid,
			...AVATAR_PART_COUNTS,
			bg: AVATAR_BG_COUNT - 1,
		};
		expect(avatarConfigSchema.safeParse(max).success).toBe(true);
	});

	it.each([
		["part index 0", { face: 0 }],
		["part past the end", { hair: 34 }],
		["fractional index", { eyes: 1.5 }],
		["bg past the end", { bg: 7 }],
		["negative bg", { bg: -1 }],
		["string index", { mouth: "2" }],
		["unknown version", { v: 2 }],
		["extra key", { extra: 1 }],
	])("rejects %s", (_label, patch) => {
		expect(avatarConfigSchema.safeParse({ ...valid, ...patch }).success).toBe(
			false,
		);
	});

	it("treats a stored config that no longer fits as missing", () => {
		expect(parseStoredAvatarConfig(valid)).toEqual(valid);
		expect(parseStoredAvatarConfig({ ...valid, hair: 99 })).toBeNull();
		expect(parseStoredAvatarConfig(null)).toBeNull();
	});
});
