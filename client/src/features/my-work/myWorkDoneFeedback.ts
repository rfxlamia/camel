import type { MyWorkItem } from "../../shared/myWorkTypes";

/** Local state of one Mark done action. */
export type ActionState =
	| { status: "idle" }
	| { status: "pending" }
	| { status: "success"; item: MyWorkItem }
	| { status: "failure"; unavailable: boolean; error: unknown };

export type MyWorkDoneFeedback = {
	kind: "success" | "warning" | "error";
	message: string;
};

type ErrorField = "status" | "code" | "message";
type ErrorFieldValue = number | string | undefined;

function errorField(error: unknown, field: ErrorField): ErrorFieldValue {
	if (typeof error !== "object" || error === null) return undefined;
	const value = (error as Record<string, unknown>)[field];
	return typeof value === "number" || typeof value === "string"
		? value
		: undefined;
}

function errorStatus(error: unknown): number | null {
	const status = errorField(error, "status");
	return typeof status === "number" && Number.isInteger(status) ? status : null;
}

function errorCode(error: unknown): string | null {
	const code = errorField(error, "code");
	return typeof code === "string" ? code.toLowerCase() : null;
}

function errorMessage(error: unknown): string | null {
	const message = errorField(error, "message");
	return typeof message === "string" && message.trim() ? message : null;
}

export function isUnavailableError(error: unknown): boolean {
	return errorStatus(error) === 404 || errorCode(error) === "not_found";
}

export function isVersionConflict(error: unknown): boolean {
	const code = errorCode(error);
	return (
		errorStatus(error) === 409 &&
		(code === "version_conflict" || code === "conflict")
	);
}

export const MARKED_DONE_FEEDBACK: MyWorkDoneFeedback = {
	kind: "success",
	message: "Marked done.",
};

/** User-facing feedback for a settled Mark done. */
export function feedback(state: ActionState): MyWorkDoneFeedback | null {
	if (state.status === "success") return MARKED_DONE_FEEDBACK;
	if (state.status !== "failure") return null;
	if (state.unavailable)
		return {
			kind: "warning",
			message: "This work item is no longer assigned to you.",
		};
	if (isVersionConflict(state.error)) {
		return {
			kind: "warning",
			message: "Someone else updated this item first — refreshed.",
		};
	}
	return {
		kind: "error",
		message:
			errorMessage(state.error) ??
			"Couldn't mark this work done. Check your connection and try again.",
	};
}
