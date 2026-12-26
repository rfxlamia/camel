// Requests that ask the member before they go through: which column (#472),
// whether to reopen completed work (#476), what a move takes along (#478), what
// a conversion changes (#556) and what a deletion or restore does (#557).
import { ApiError } from "./apiError";
import { askWorkItemPrompt, questionIn } from "./workItemPrompts";

/** The same request, with the member's answers so far. */
function withAnswers(
	init: RequestInit | undefined,
	answers: object,
): RequestInit {
	const add = (json: unknown) =>
		JSON.stringify({ ...JSON.parse(String(json)), ...answers });
	if (!(init?.body instanceof FormData))
		return { ...init, body: add(init?.body ?? "{}") };
	// A multipart create keeps its fields in `metadata`.
	init.body.set("metadata", add(init.body.get("metadata") ?? "{}"));
	return init;
}

/**
 * Sends a change. When its status fits several columns (#472) the member picks
 * one, and when it would open work under a Done Task or Epic (#476), take a
 * Task out of its project (#478) or convert work (#556), the member sees that
 * first and a yes sends it again. A repeated question means that its subject changed since, so
 * the member is asked about the new one.
 */
export async function sendAsking(
	init: RequestInit | undefined,
	send: (init?: RequestInit) => Promise<Response>,
): Promise<Response> {
	const asked = new Set<string>();
	let answers = {};
	let next = init;
	let picked = false;
	for (;;) {
		let refusal: ApiError;
		try {
			return await send(next);
		} catch (err) {
			if (!(err instanceof ApiError)) throw err;
			refusal = err;
		}
		const question = questionIn(refusal);
		if (!question) throw refusal;
		const { kind } = question.prompt;
		const yes = await askWorkItemPrompt({
			...question.prompt,
			changed: asked.has(kind),
			...(kind === "move" && { picked }),
		});
		if (yes === null) throw refusal;
		if (!yes)
			throw new ApiError("Nothing was changed.", 409, "change_declined");
		picked = typeof yes === "object" && "projectId" in yes;
		if (typeof yes === "object" && "projectId" in yes) {
			// Another project has its own preview, so this is a first question.
			// Its token is one that never matches; nothing of the old one stays.
			asked.delete(kind);
			answers = {
				...answers,
				...yes,
				epicId: undefined,
				moveColumns: undefined,
				confirmMove: "preview",
			};
		} else {
			asked.add(kind);
			answers = {
				...answers,
				...question.yes,
				...(typeof yes === "number" && { columnId: yes }),
				...(typeof yes === "object" && yes),
			};
		}
		next = withAnswers(init, answers);
	}
}
