// Bearer tokens that travel in URL paths (workspace invite links are 43-char
// base64url HMAC digests) must not reach logs. Shape-based so it also works on
// mount-stripped paths, where the route is no longer known.
const TOKEN_SEGMENT = /^[A-Za-z0-9_-]{43}$/;

/** Returns the path with every token-shaped segment replaced by ":token". */
export function pathForLog(path: string | undefined): string {
	if (!path) return path ?? "";
	if (path.length < 43) return path;
	return path
		.split("/")
		.map((segment) => (TOKEN_SEGMENT.test(segment) ? ":token" : segment))
		.join("/");
}
