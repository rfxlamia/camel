import { describe, expect, it } from "vitest";
import type { AvatarPartCounts } from "../auth";
import {
	AVATAR_STARTER,
	avatarPreviewUrl,
	randomAvatar,
	stepAvatarPart,
} from "./avatarEditor";

const counts: AvatarPartCounts = {
	face: 8,
	hair: 33,
	eyes: 6,
	mouth: 10,
	outfit: 25,
	accessory: 11,
	facialHair: 9,
	bg: 7,
};

describe("avatar editor helpers", () => {
	it("steps a part and wraps at both ends", () => {
		expect(stepAvatarPart(AVATAR_STARTER, "face", 1, counts).face).toBe(2);
		expect(
			stepAvatarPart({ ...AVATAR_STARTER, face: 8 }, "face", 1, counts).face,
		).toBe(1);
		expect(stepAvatarPart(AVATAR_STARTER, "eyes", -1, counts).eyes).toBe(6);
	});

	it("randomizes inside the bounds", () => {
		for (let run = 0; run < 50; run += 1) {
			const config = randomAvatar(counts);
			expect(config.v).toBe(1);
			for (const [key, count] of Object.entries(counts)) {
				const value = config[key as keyof typeof counts];
				const min = key === "bg" ? 0 : 1;
				const max = key === "bg" ? count - 1 : count;
				expect(value).toBeGreaterThanOrEqual(min);
				expect(value).toBeLessThanOrEqual(max);
			}
		}
	});

	it("builds the preview url from the config", () => {
		expect(avatarPreviewUrl({ ...AVATAR_STARTER, hair: 5, bg: 3 })).toBe(
			"/api/avatars/preview?face=1&hair=5&eyes=1&mouth=1&outfit=1&accessory=1&facialHair=1&bg=3",
		);
	});
});
