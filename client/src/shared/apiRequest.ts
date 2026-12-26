import type { FocusSession } from "../types";
import type { TaskCreateFieldErrors } from "./taskCreateContracts";
import { publishAutoError } from "./ticketIntakeBus";
import {
	askWorkItemPrompt,
	type CompletedAncestor,
	type Conversion,
	type Deletion,
	type DeletionChoices,
	type EpicMove,
	type ProjectMove,
	questionIn,
} from "./workItemPrompts";

export class ApiError extends Error {
	session?: FocusSession | null;
	/** With `completed_ancestors`: the completed work the change would reopen. */
	ancestors?: CompletedAncestor[];
	/** With `project_move`: what the change does beyond itself. */
	move?: ProjectMove | EpicMove;
	/** With `conversion`: what converting would do (#556). */
	conversion?: Conversion;
	/** With `deletion` and `deletion_choices` (#557). */
	deletion?: Deletion;
	choices?: DeletionChoices;

	constructor(
		message: string,
		public status: number,
		public code?: string,
		public retryAfterMs?: number,
		public fieldErrors?: TaskCreateFieldErrors,
		session?: FocusSession | null,
	) {
		super(message);
		this.session = session;
	}
}

/** 409 codes whose message says what the member can do (#475, #476, #478). */
const REFUSAL_CODES = new Set([
	"change_declined",
	"column_has_parent_tasks",
	"completed_ancestors",
	"agent_board",
	"conversion",
	"deletion",
	"deletion_choices",
	"epic_done",
	"epic_has_tasks",
	"open_subtasks",
	"project_move",
	"required_column",
	"status_column_unmappable",
	"task_done",
	"task_has_subtasks",
	"tasks_busy",
	"wip_limit_reached",
]);

/**
 * The sentence for a refused change, else null. Check it before giving a 409
 * other words, such as the WIP limit's.
 */
export function refusalMessage(err: unknown): string | null {
	return err instanceof Error &&
		"code" in err &&
		REFUSAL_CODES.has(String(err.code))
		? err.message
		: null;
}

export interface RequestOptions {
	userInitiated?: boolean;
	userAction?: string;
}

type ErrorFallback = string | ((status: number) => string);

export interface ApiRequest {
	<T>(path: string, init?: RequestInit, options?: RequestOptions): Promise<T>;
	stream(
		path: string,
		body: Record<string, unknown>,
	): Promise<ReadableStream<Uint8Array>>;
	blob(path: string, credentials?: RequestCredentials): Promise<Blob>;
	raw<T>(
		path: string,
		init?: RequestInit,
		fallback?: ErrorFallback,
		validateStatus?: boolean,
	): Promise<T>;
}

let requestBaseUrl = "";
let requestFetch: typeof fetch | null = null;

export function configureRequestBoundaryForTests(
	options: { baseUrl?: string; fetchImpl?: typeof fetch | null } = {},
): void {
	if (options.baseUrl !== undefined) requestBaseUrl = options.baseUrl;
	if (options.fetchImpl !== undefined) requestFetch = options.fetchImpl;
}

export function resetRequestBoundaryForTests(): void {
	requestBaseUrl = "";
	requestFetch = null;
}

function readCookie(name: string): string | null {
	if (typeof document === "undefined") return null;
	const match = document.cookie.match(
		new RegExp(
			"(?:^|; )" + name.replace(/[.$?*|{}()[\]\\/+^]/g, "\\$&") + "=([^;]*)",
		),
	);
	return match ? decodeURIComponent(match[1]) : null;
}

async function throwRequestError(
	res: Response,
	endpoint: string,
	options?: RequestOptions,
	fallback = `Request failed (${res.status})`,
): Promise<never> {
	let message = fallback;
	let code: string | undefined;
	let retryAfterMs: number | undefined;
	let fieldErrors: TaskCreateFieldErrors | undefined;
	let session: FocusSession | null | undefined;
	let ancestors: CompletedAncestor[] | undefined;
	let move: ApiError["move"];
	let conversion: Conversion | undefined;
	let deletion: Deletion | undefined;
	let choices: DeletionChoices | undefined;
	try {
		const body = await res.json();
		if (body.error) message = body.error;
		if (body.message) message = body.message;
		if (body.code) code = body.code;
		if (typeof body.retryAfterMs === "number") retryAfterMs = body.retryAfterMs;
		if (body.fieldErrors !== undefined) fieldErrors = body.fieldErrors;
		if (Array.isArray(body.ancestors)) ancestors = body.ancestors;
		if (body.move) move = body.move;
		if (body.conversion) conversion = body.conversion;
		if (body.deletion) deletion = body.deletion;
		if (body.destinations) choices = body;
		if ("session" in body) session = body.session as FocusSession | null;
	} catch {
		// Non-JSON error body.
	}
	if (options?.userInitiated && res.status >= 500) {
		publishAutoError({
			endpoint,
			status: res.status,
			message,
			timestamp: new Date().toISOString(),
			userAction: options.userAction,
		});
	}
	const error = new ApiError(
		message,
		res.status,
		code,
		retryAfterMs,
		fieldErrors,
		session,
	);
	error.ancestors = ancestors;
	error.move = move;
	error.conversion = conversion;
	error.deletion = deletion;
	error.choices = choices;
	throw error;
}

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
 * Sends a change. When it would open work under a Done Task or Epic (#476),
 * take a Task out of its project (#478) or convert work (#556), the member
 * sees that first and a yes
 * sends it again. A repeated question means that its subject changed since, so
 * the member is asked about the new one.
 */
async function sendAsking(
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
		const chosen = typeof yes === "object" ? yes : {};
		answers = { ...answers, ...question.yes, ...chosen };
		next = withAnswers(init, answers);
	}
}

export function createApiRequest(): ApiRequest {
	const execute = async (
		path: string,
		init?: RequestInit,
		options?: RequestOptions,
		fallback?: ErrorFallback,
		validateStatus = true,
	): Promise<Response> => {
		const method = (init?.method ?? "GET").toUpperCase();
		const headers = new Headers(init?.headers);
		const endpoint = `${requestBaseUrl}/api${path}`;
		if (!(init?.body instanceof FormData) && !headers.has("Content-Type")) {
			headers.set("Content-Type", "application/json");
		}
		if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
			const csrf = readCookie("csrf_token");
			if (csrf) headers.set("X-CSRF-Token", csrf);
		}
		const res = await (requestFetch ?? fetch)(endpoint, {
			...init,
			headers,
			credentials: init?.credentials ?? "include",
		});
		if (validateStatus && !res.ok) {
			await throwRequestError(
				res,
				endpoint,
				options,
				typeof fallback === "function" ? fallback(res.status) : fallback,
			);
		}
		return res;
	};

	const request = (async <T>(
		path: string,
		init?: RequestInit,
		options?: RequestOptions,
	): Promise<T> => {
		const res = await sendAsking(init, (next) => execute(path, next, options));
		if (res.status === 204) return undefined as T;
		return res.json();
	}) as ApiRequest;

	request.stream = async (path, body) => {
		const res = await execute(path, {
			method: "POST",
			body: JSON.stringify(body),
		});
		if (!res.body) throw new ApiError("Empty response body", res.status);
		return res.body;
	};
	request.blob = async (path, credentials = "include") =>
		(await execute(path, { credentials })).blob();
	request.raw = async <T>(
		path: string,
		init?: RequestInit,
		fallback?: ErrorFallback,
		validateStatus = true,
	): Promise<T> => {
		const res = await execute(path, init, undefined, fallback, validateStatus);
		// Specialized JSON fetches (logo upload / OAuth) historically parse
		// their response even on 204; only the ordinary request skips parsing.
		return res.json();
	};
	return request;
}
