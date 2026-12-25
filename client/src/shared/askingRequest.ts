// Requests that ask the member before they go through: which column (#472),
// whether to reopen completed work (#476), and what a move takes along (#478).
import { ApiError } from "./apiError";
import { askWorkItemPrompt } from "./workItemPrompts";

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

/** What a refusal asks the member, and the fields that say yes to it. */
function questionIn({ code, ancestors, move, columns }: ApiError) {
	// Here the answer itself is the field to send.
	if (code === "column_choice" && columns?.length) {
		return { prompt: { kind: "column" as const, columns }, yes: {} };
	}
	if (code === "completed_ancestors" && ancestors?.length) {
		return {
			prompt: { kind: "reopen" as const, ancestors },
			yes: {
				reopenAncestors: ancestors.map(({ id, version }) => ({ id, version })),
			},
		};
	}
	if (code === "project_move" && move) {
		return {
			prompt: { kind: "move" as const, move },
			yes: { confirmMove: move.token },
		};
	}
	return null;
}

/**
 * Sends a change. When its status fits several columns (#472) the member picks
 * one, and when it would open work under a Done Task or Epic (#476) or
 * take a Task out of its project (#478), the member sees that first and a yes
 * sends it again. A repeated question means that its subject changed since, so
 * the member is asked about the new one.
 */
export async function sendAsking(
	init: RequestInit | undefined,
	send: (init?: RequestInit) => Promise<Response>,
): Promise<Response> {
	const asked = new Set<string>();
	let answers = {};
	let next = init;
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
		});
		if (yes === null) throw refusal;
		if (!yes)
			throw new ApiError("Nothing was changed.", 409, "change_declined");
		asked.add(kind);
		answers = {
			...answers,
			...question.yes,
			...(typeof yes === "number" && { columnId: yes }),
		};
		next = withAnswers(init, answers);
	}
}
