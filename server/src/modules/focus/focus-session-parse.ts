import { z } from "zod";
import { parseWith } from "../../validators/http.js";
import { intField } from "../../validators/schemas.js";

/** The single legacy 400 body for every malformed focus-session request. */
export const FOCUS_INVALID_BODY = "Invalid request body";

const sessionIdentity = {
	version: intField(FOCUS_INVALID_BODY).optional(),
	sessionId: intField(FOCUS_INVALID_BODY).optional(),
};

const focusTarget = z.object({
	action: z.enum(["focus", "switch"]),
	taskId: intField(FOCUS_INVALID_BODY),
	...sessionIdentity,
});

const focusPostBody = z.union([
	focusTarget
		.extend({ columnId: intField(FOCUS_INVALID_BODY).nullable() })
		.transform(({ columnId, ...target }) => ({
			...target,
			source: columnId == null ? ("tracker" as const) : ("board" as const),
		})),
	focusTarget.extend({ source: z.enum(["board", "tracker"]) }),
]);
const focusPatchBody = z.object({
	action: z.enum(["start", "pause", "resume", "finish"]),
	version: intField(FOCUS_INVALID_BODY),
	sessionId: intField(FOCUS_INVALID_BODY),
});

export function parseFocusPostBody(body: unknown) {
	return parseWith(focusPostBody, body, { message: FOCUS_INVALID_BODY });
}

export function parseFocusPatchBody(body: unknown) {
	return parseWith(focusPatchBody, body, { message: FOCUS_INVALID_BODY });
}
