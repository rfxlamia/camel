import type { FocusSession } from "../types";
import { ApiError } from "./apiError";
import { sendAsking } from "./askingRequest";
import type { TaskCreateFieldErrors } from "./taskCreateContracts";
import { publishAutoError } from "./ticketIntakeBus";
import type {
	ColumnCandidate,
	CompletedAncestor,
	Conversion,
	Deletion,
	DeletionChoices,
	RestorePreview,
} from "./workItemPrompts";

export { ApiError };

/** 409 codes whose message says what the member can do (#475, #476, #478). */
const REFUSAL_CODES = new Set([
	"agent_board",
	"change_declined",
	"column_choice",
	"column_has_archived_tasks",
	"column_has_parent_tasks",
	"column_outside_workflow",
	"column_status_mismatch",
	"completed_ancestors",
	"conversion",
	"deletion",
	"deletion_choices",
	"epic_done",
	"epic_has_tasks",
	"epic_project_deleted",
	"no_done_column",
	"open_subtasks",
	"project_archived",
	"project_deleted",
	"project_move",
	"required_column",
	"restore",
	"restore_task_first",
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
	let columns: ColumnCandidate[] | undefined;
	let conversion: Conversion | undefined;
	let deletion: Deletion | undefined;
	let choices: DeletionChoices | undefined;
	let restore: RestorePreview | undefined;
	try {
		const body = await res.json();
		if (body.error) message = body.error;
		if (body.message) message = body.message;
		if (body.code) code = body.code;
		if (typeof body.retryAfterMs === "number") retryAfterMs = body.retryAfterMs;
		if (body.fieldErrors !== undefined) fieldErrors = body.fieldErrors;
		if (Array.isArray(body.ancestors)) ancestors = body.ancestors;
		if (body.move) move = body.move;
		if (Array.isArray(body.columns)) columns = body.columns;
		if (body.conversion) conversion = body.conversion;
		if (body.deletion) deletion = body.deletion;
		if (body.destinations) choices = body;
		if (body.restore) restore = body.restore;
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
	error.columns = columns;
	error.conversion = conversion;
	error.deletion = deletion;
	error.choices = choices;
	error.restore = restore;
	throw error;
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
