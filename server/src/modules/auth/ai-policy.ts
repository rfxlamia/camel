import { z } from "zod";
import { parseWith } from "../../validators/http.js";

const scopes = [
	"tasks:read",
	"tasks:create",
	"tasks:update",
	"tasks:move",
	"comments:write",
	"tasks:delete",
] as const;
const grant = z
	.object({
		name: z.string().trim().min(1).max(60),
		days: z.number().int().min(1).max(90),
		scopes: z.array(z.enum(scopes)).min(1).max(6),
	})
	.strict();
export function parseGrant(input: unknown) {
	return parseWith(grant, input, { message: "Invalid token settings" });
}
export function permission(method: string, path: string) {
	const route = method + " " + path;
	if (
		/^GET \/(board|members|grants|cards\/[1-9]\d*(\/(comments|checklist))?)$/.test(
			route,
		)
	)
		return "tasks:read";
	if (route === "POST /cards") return "tasks:create";
	if (/^POST \/cards\/[1-9]\d*\/move$/.test(route)) return "tasks:move";
	if (/^POST \/cards\/[1-9]\d*\/comments$/.test(route)) return "comments:write";
	if (/^DELETE \/cards\/[1-9]\d*$/.test(route)) return "tasks:delete";
	if (
		/^(PATCH \/cards\/[1-9]\d*(\/checklist\/[1-9]\d*)?|POST \/cards\/[1-9]\d*\/checklist)$/.test(
			route,
		)
	)
		return "tasks:update";
}
