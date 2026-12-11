import type { ReactNode, SyntheticEvent } from "react";

const stop = (event: SyntheticEvent) => event.stopPropagation();

/**
 * Wraps an inline card editor (chip + its portaled popover) so pointer, click
 * and key events never reach the draggable card: no drag starts and the
 * detail panel does not open. Mousedown is deliberately left alone so other
 * open popovers still see an outside press and close.
 */
export function CardInlineEditFrame({
	children,
	className = "inline-flex",
}: {
	children: ReactNode;
	className?: string;
}) {
	return (
		<span
			className={className}
			onPointerDown={stop}
			onClick={stop}
			onKeyDown={stop}
		>
			{children}
		</span>
	);
}
