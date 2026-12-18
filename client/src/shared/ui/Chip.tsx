import { Check } from "lucide-react";
import type { ComponentPropsWithRef, ReactNode } from "react";

const NEUTRAL_TONE = "bg-subtle text-content hover:bg-contrast";

export type ChipInset = "none" | "leading";

export interface ChipClassOptions {
	selected: boolean;
	/** Background and text colour; replaces the neutral tone (e.g. a label colour). */
	tone?: string;
	/** "leading" tucks the start edge in for an avatar. */
	inset?: ChipInset;
}

/**
 * One selectable chip look (#362): radius from the theme's chip token, a ring
 * and a check once chosen, so selection never rests on colour alone.
 */
export function chipClass({
	selected,
	tone = NEUTRAL_TONE,
	inset = "none",
}: ChipClassOptions) {
	return [
		"inline-flex h-7 max-w-full items-center gap-1.5 rounded-chip text-sm font-semibold",
		"transition-[scale,box-shadow] duration-150 ease-out motion-reduce:transition-none",
		"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[.97]",
		tone,
		inset === "leading" ? "pr-2.5 pl-1" : "px-2.5",
		selected ? "ring-2 ring-content" : "",
	]
		.filter(Boolean)
		.join(" ");
}

export type ChipProps = Omit<ComponentPropsWithRef<"button">, "type"> &
	ChipClassOptions & {
		/** Icon or avatar shown before the label. */
		leading?: ReactNode;
	};

/** A toggle chip: a button with aria-pressed. Behaviour stays with the caller. */
export function Chip({
	selected,
	tone,
	inset,
	leading,
	className,
	children,
	...props
}: ChipProps) {
	return (
		<button
			{...props}
			type="button"
			aria-pressed={selected}
			className={`${chipClass({ selected, tone, inset })}${className ? ` ${className}` : ""}`}
		>
			{leading}
			<span className="truncate">{children}</span>
			{selected && (
				<Check
					data-slot="chip-check"
					size={13}
					className="shrink-0"
					aria-hidden
				/>
			)}
		</button>
	);
}
