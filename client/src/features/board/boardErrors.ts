import { ApiError } from "../../api";
import { refusalMessage } from "../../shared/apiRequest";

type ToastArgs = [text: string, tone: "warning" | "error"];

/** What to say when the server did not move a card. */
export function moveErrorToast(err: unknown): ToastArgs {
	if (err instanceof ApiError && err.code === "version_conflict")
		return ["Someone else moved this card first — board refreshed.", "warning"];
	if (err instanceof ApiError && err.status === 409)
		return [
			refusalMessage(err) ?? "WIP limit reached — finish something first.",
			"warning",
		];
	return [
		"Couldn't move the card. Check your connection and try again.",
		"error",
	];
}

/**
 * The server's sentence when it refuses to delete a card or column, such as a
 * Task that still has Subtasks (#476); null for any other failure.
 */
export function deleteRefusal(err: unknown): string | null {
	if (!(err instanceof ApiError)) return null;
	// Such as a destination that went away while the question was open (#557).
	if (err.status === 400) return err.message;
	return err.status === 409 &&
		err.code !== undefined &&
		err.code !== "version_conflict"
		? err.message
		: null;
}
