import type { AvatarConfig, AvatarPartKey } from "./avatar-config.js";
import {
	AVATAR_BACKGROUNDS,
	AVATAR_BODY,
	AVATAR_PARTS,
	type AvatarPart,
} from "./avatar-parts.generated.js";

// Avatartion's canvas: parts are 306 wide, drawn from the top-left, cropped
// at 294 high. Order matches its z-index enum.
const WIDTH = 306;
const HEIGHT = 294;
const DRAW_ORDER: AvatarPartKey[] = [
	"outfit",
	"face",
	"hair",
	"eyes",
	"mouth",
	"facialHair",
	"accessory",
];

function layer(part: AvatarPart): string {
	return `<svg width="${WIDTH}" height="${part.height}">${part.svg}</svg>`;
}

export function renderAvatarSvg(config: AvatarConfig): string {
	const fill = AVATAR_BACKGROUNDS[config.bg]?.fill;
	const background = fill
		? `<rect width="${WIDTH}" height="${HEIGHT}" fill="${fill}"/>`
		: "";
	const parts = DRAW_ORDER.map((key) => {
		const part = AVATAR_PARTS[key][config[key] - 1];
		if (!part) throw new Error(`Avatar ${key} ${config[key]} is missing`);
		return layer(part);
	});
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}">${background}${layer(AVATAR_BODY)}${parts.join("")}</svg>`;
}
