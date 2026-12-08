/** Part indexes of a saved avatar; mirrors the server's users.avatar_config. */
export interface AvatarConfig {
	v: 1;
	face: number;
	hair: number;
	eyes: number;
	mouth: number;
	outfit: number;
	accessory: number;
	facialHair: number;
	/** 0 = no background, 1..6 = pastel swatches. */
	bg: number;
}

export type AvatarPartKey = Exclude<keyof AvatarConfig, "v" | "bg">;

/** How many choices each part has; `bg` counts the background swatches. */
export type AvatarPartCounts = Record<AvatarPartKey | "bg", number>;

export interface AvatarSettings {
	config: AvatarConfig | null;
	parts: AvatarPartCounts;
}
