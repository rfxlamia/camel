import type { Request } from "express";

/** True when the request's If-None-Match lists `etag` (strong or weak form). */
export function matchesIfNoneMatch(req: Request, etag: string): boolean {
	const value = req.headers["if-none-match"];
	if (typeof value !== "string") return false;
	return value
		.split(",")
		.map((candidate) => candidate.trim())
		.some((candidate) => candidate === etag || candidate === `W/${etag}`);
}
