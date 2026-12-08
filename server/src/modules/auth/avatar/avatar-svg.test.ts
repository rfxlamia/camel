import { describe, expect, it } from "vitest";
import {
	AVATAR_BG_COUNT,
	AVATAR_PART_COUNTS,
	type AvatarConfig,
} from "./avatar-config.js";
import { renderAvatarSvg } from "./avatar-svg.js";

const base: AvatarConfig = {
	v: 1,
	face: 1,
	hair: 1,
	eyes: 1,
	mouth: 1,
	outfit: 1,
	accessory: 1,
	facialHair: 1,
	bg: 0,
};

describe("renderAvatarSvg", () => {
	it("draws a standalone svg in the Avatartion canvas", () => {
		const svg = renderAvatarSvg(base);
		expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(
			true,
		);
		expect(svg).toContain('viewBox="0 0 306 294"');
		expect(svg).not.toContain("<rect");
	});

	it("paints the chosen background", () => {
		expect(renderAvatarSvg({ ...base, bg: 1 })).toContain(
			'<rect width="306" height="294" fill="#',
		);
	});

	it("composes every allowed part without inline styles or scripts", () => {
		for (const [key, count] of Object.entries(AVATAR_PART_COUNTS)) {
			for (let index = 1; index <= count; index += 1) {
				const svg = renderAvatarSvg({ ...base, [key]: index });
				expect(svg.length).toBeGreaterThan(200);
				expect(svg).not.toMatch(/style=|<script|\son[a-z]+=/i);
			}
		}
		for (let bg = 0; bg < AVATAR_BG_COUNT; bg += 1) {
			expect(renderAvatarSvg({ ...base, bg })).toContain("</svg>");
		}
	});

	it("gives different configs different markup", () => {
		expect(renderAvatarSvg({ ...base, hair: 5 })).not.toBe(
			renderAvatarSvg({ ...base, hair: 6 }),
		);
	});
});
