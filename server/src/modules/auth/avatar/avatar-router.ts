import { createHash } from "node:crypto";
import { type Request, type Response, Router } from "express";
import { z } from "zod";
import { matchesIfNoneMatch } from "../../../lib/http-etag.js";
import { parseWith, sendValidationError } from "../../../validators/http.js";
import {
	AVATAR_BG_COUNT,
	AVATAR_PART_COUNTS,
	avatarConfigSchema,
	avatarPreviewSchema,
	parseStoredAvatarConfig,
} from "./avatar-config.js";
import { type AvatarStore, avatarStore } from "./avatar-store.js";
import { renderAvatarSvg } from "./avatar-svg.js";

// A user with no saved avatar falls back to the photo their sign-in provider
// gave us, but only from the providers Camel signs in with.
const PHOTO_HOSTS = [
	/^avatars\.githubusercontent\.com$/,
	/^lh[3-6]\.googleusercontent\.com$/,
];
const FALLBACK_CACHE = "private, max-age=300";

const userIdParam = z
	.string()
	.regex(/^\d+$/, "Invalid user id")
	.transform(Number)
	.refine((id) => Number.isSafeInteger(id) && id > 0, "Invalid user id");

function allowedPhoto(image: string | null): string | null {
	if (!image) return null;
	try {
		const url = new URL(image);
		if (url.protocol !== "https:") return null;
		return PHOTO_HOSTS.some((host) => host.test(url.hostname))
			? url.href
			: null;
	} catch {
		return null;
	}
}

function sendSvg(req: Request, res: Response, svg: string): void {
	const etag = `"${createHash("sha256").update(svg).digest("base64url").slice(0, 27)}"`;
	res.setHeader("ETag", etag);
	res.setHeader("Cache-Control", "private, no-cache");
	res.setHeader("X-Content-Type-Options", "nosniff");
	res.setHeader("Content-Security-Policy", "default-src 'none'");
	if (matchesIfNoneMatch(req, etag)) {
		res.status(304).end();
		return;
	}
	res.type("image/svg+xml").send(svg);
}

export function createAvatarRouter(store: AvatarStore = avatarStore): Router {
	const avatars = Router();

	avatars.get("/me", async (req, res) => {
		const config = parseStoredAvatarConfig(await store.getOwn(req.user!.id));
		res.json({ config, parts: { ...AVATAR_PART_COUNTS, bg: AVATAR_BG_COUNT } });
	});

	avatars.put("/me", async (req, res) => {
		const parsed = parseWith(avatarConfigSchema, req.body, {
			fieldErrors: true,
		});
		if (!parsed.ok) {
			sendValidationError(res, parsed.body);
			return;
		}
		await store.save(req.user!.id, parsed.data);
		res.json({ config: parsed.data });
	});

	avatars.delete("/me", async (req, res) => {
		await store.clear(req.user!.id);
		res.status(204).end();
	});

	avatars.get("/preview", (req, res) => {
		const parsed = parseWith(avatarPreviewSchema, req.query);
		if (!parsed.ok) {
			sendValidationError(res, parsed.body);
			return;
		}
		sendSvg(req, res, renderAvatarSvg(parsed.data));
	});

	avatars.get("/:userId", async (req, res) => {
		const parsed = parseWith(userIdParam, req.params.userId);
		if (!parsed.ok) {
			sendValidationError(res, parsed.body);
			return;
		}
		const avatar = await store.getVisible(req.user!.id, parsed.data);
		const config = parseStoredAvatarConfig(avatar?.config);
		if (config) {
			sendSvg(req, res, renderAvatarSvg(config));
			return;
		}
		const photo = allowedPhoto(avatar?.image ?? null);
		if (photo) {
			res.setHeader("Cache-Control", FALLBACK_CACHE);
			res.redirect(302, photo);
			return;
		}
		// Never cache "no avatar": the user may save one a moment later, and a
		// cached 404 would keep their initials on screen.
		res.setHeader("Cache-Control", "no-store");
		res.status(404).json({ error: "Not found" });
	});

	return avatars;
}
