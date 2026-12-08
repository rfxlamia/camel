import type { AvatarConfig, AvatarPartCounts, AvatarPartKey } from "../auth";

/** Shown in the editor before someone has saved an avatar. */
export const AVATAR_STARTER: AvatarConfig = {
	v: 1,
	face: 1,
	hair: 1,
	eyes: 1,
	mouth: 1,
	outfit: 1,
	accessory: 1,
	facialHair: 1,
	bg: 1,
};

export const AVATAR_PART_LABELS: Record<AvatarPartKey, string> = {
	face: "Face",
	hair: "Hair",
	eyes: "Eyes",
	mouth: "Mouth",
	outfit: "Outfit",
	accessory: "Accessory",
	facialHair: "Facial hair",
};

/** Parts whose first choice is "none". */
export const AVATAR_OPTIONAL_PARTS: ReadonlySet<AvatarPartKey> = new Set([
	"hair",
	"accessory",
	"facialHair",
]);

/** Move one part forward or back, wrapping around its choices. */
export function stepAvatarPart(
	config: AvatarConfig,
	key: AvatarPartKey,
	delta: 1 | -1,
	counts: AvatarPartCounts,
): AvatarConfig {
	const count = counts[key];
	const next = ((config[key] - 1 + delta + count) % count) + 1;
	return { ...config, [key]: next };
}

function pick(count: number): number {
	return Math.floor(Math.random() * count) + 1;
}

export function randomAvatar(counts: AvatarPartCounts): AvatarConfig {
	return {
		v: 1,
		face: pick(counts.face),
		hair: pick(counts.hair),
		eyes: pick(counts.eyes),
		mouth: pick(counts.mouth),
		outfit: pick(counts.outfit),
		accessory: pick(counts.accessory),
		facialHair: pick(counts.facialHair),
		bg: pick(counts.bg) - 1,
	};
}

export function avatarPreviewUrl(config: AvatarConfig): string {
	const query = new URLSearchParams({
		face: String(config.face),
		hair: String(config.hair),
		eyes: String(config.eyes),
		mouth: String(config.mouth),
		outfit: String(config.outfit),
		accessory: String(config.accessory),
		facialHair: String(config.facialHair),
		bg: String(config.bg),
	});
	return `/api/avatars/preview?${query}`;
}
