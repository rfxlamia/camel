import { z } from "zod";
import { AVATAR_BACKGROUNDS, AVATAR_PARTS } from "./avatar-parts.generated.js";

export type AvatarPartKey = keyof typeof AVATAR_PARTS;

export const AVATAR_PART_COUNTS = {
	face: AVATAR_PARTS.face.length,
	hair: AVATAR_PARTS.hair.length,
	eyes: AVATAR_PARTS.eyes.length,
	mouth: AVATAR_PARTS.mouth.length,
	outfit: AVATAR_PARTS.outfit.length,
	accessory: AVATAR_PARTS.accessory.length,
	facialHair: AVATAR_PARTS.facialHair.length,
} satisfies Record<AvatarPartKey, number>;

export const AVATAR_BG_COUNT = AVATAR_BACKGROUNDS.length;

const partIndex = (key: AvatarPartKey) =>
	z
		.number(`${key} must be a number`)
		.int(`${key} must be a whole number`)
		.min(1, `${key} is out of range`)
		.max(AVATAR_PART_COUNTS[key], `${key} is out of range`);

const bgIndex = z
	.number("bg must be a number")
	.int("bg must be a whole number")
	.min(0, "bg is out of range")
	.max(AVATAR_BG_COUNT - 1, "bg is out of range");

const fields = {
	face: partIndex("face"),
	hair: partIndex("hair"),
	eyes: partIndex("eyes"),
	mouth: partIndex("mouth"),
	outfit: partIndex("outfit"),
	accessory: partIndex("accessory"),
	facialHair: partIndex("facialHair"),
	bg: bgIndex,
};

/** Body of PUT /avatars/me and the shape stored in users.avatar_config. */
export const avatarConfigSchema = z.strictObject({
	v: z.literal(1, "Unsupported avatar version"),
	...fields,
});

export type AvatarConfig = z.output<typeof avatarConfigSchema>;

const fromQuery = (schema: z.ZodNumber) =>
	z.preprocess(
		(value) =>
			typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value,
		schema,
	);

/** Query of GET /avatars/preview: the same indexes, sent as strings. */
export const avatarPreviewSchema = z
	.object({
		face: fromQuery(fields.face),
		hair: fromQuery(fields.hair),
		eyes: fromQuery(fields.eyes),
		mouth: fromQuery(fields.mouth),
		outfit: fromQuery(fields.outfit),
		accessory: fromQuery(fields.accessory),
		facialHair: fromQuery(fields.facialHair),
		bg: fromQuery(fields.bg),
	})
	.transform((query): AvatarConfig => ({ v: 1, ...query }));

/** A stored config that no longer fits the parts is treated as no avatar. */
export function parseStoredAvatarConfig(value: unknown): AvatarConfig | null {
	const result = avatarConfigSchema.safeParse(value);
	return result.success ? result.data : null;
}
