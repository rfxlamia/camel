import type { MyWorkDoneActionController } from "./useMyWorkDoneAction";

/** Success / warning / error feedback after a Mark done attempt. */
export function ActionMessage({
	message,
	className = "",
}: Pick<MyWorkDoneActionController, "message"> & { className?: string }) {
	if (!message) return null;
	return (
		<span
			role={message.kind === "success" ? "status" : "alert"}
			className={`text-[11px] ${message.kind === "success" ? "text-success-900" : message.kind === "warning" ? "text-warning-900" : "text-error-900"} ${className}`}
		>
			{message.message}
		</span>
	);
}

/**
 * The node Mark done's aria-describedby points at: the visible reason when
 * disabled, otherwise an sr-only description. Always rendered.
 */
export function ActionReason({
	reasonId,
	disabledReason,
	className = "",
}: Pick<MyWorkDoneActionController, "reasonId" | "disabledReason"> & {
	className?: string;
}) {
	return (
		<span
			id={reasonId}
			role={disabledReason ? "note" : undefined}
			className={`text-[11px] leading-snug ${disabledReason ? "text-neutral-600" : "sr-only"} ${className}`}
		>
			{disabledReason ?? "Marks this work item done."}
		</span>
	);
}
