import { createAuthApi } from "./authApi";

export { AuthShowcase } from "./AuthShowcase";
export type {
	AvatarConfig,
	AvatarPartCounts,
	AvatarPartKey,
	AvatarSettings,
	PresenceUser,
	User,
} from "./user";
// Load transport factories before UI re-exports, which can import the facade.
export { createAuthApi };
