import type { LucideProps } from "lucide-react";

/** Lucide's call shape, so group styles can mix lucide and custom icons. */
export type MyWorkGroupIconProps = Omit<LucideProps, "ref">;

/**
 * Not started: a ring with a centre dot, so the group mark never reads as the
 * empty Mark done circle on its rows.
 */
export function NotStartedIcon({
	size = 20,
	absoluteStrokeWidth: _absolute,
	...props
}: MyWorkGroupIconProps) {
	return (
		<svg width={size} height={size} viewBox="0 0 20 20" fill="none" {...props}>
			<circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.8" />
			<circle cx="10" cy="10" r="2.2" fill="currentColor" />
		</svg>
	);
}

/** In progress: an open arc with a play mark. */
export function InProgressIcon({
	size = 20,
	absoluteStrokeWidth: _absolute,
	...props
}: MyWorkGroupIconProps) {
	return (
		<svg width={size} height={size} viewBox="0 0 20 20" fill="none" {...props}>
			<path
				d="M10 2.5a7.5 7.5 0 1 1-5.3 2.2"
				stroke="currentColor"
				strokeWidth="1.8"
				strokeLinecap="round"
			/>
			<path d="M8.2 6.8l4.8 3.2-4.8 3.2V6.8z" fill="currentColor" />
		</svg>
	);
}
