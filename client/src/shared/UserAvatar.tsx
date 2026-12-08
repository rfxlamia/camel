import { type ReactNode, useState, useSyncExternalStore } from "react";

/** "Jane Doe" → "JD", "cher" → "CH", "" → "?". */
export function initials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	if (parts.length === 0) return "?";
	if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
	return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// Full class strings so Tailwind keeps them.
const TINTS = [
	"bg-cat-lavender-200 text-cat-lavender-700",
	"bg-cat-sky-200 text-cat-sky-700",
	"bg-cat-butter-200 text-cat-butter-700",
	"bg-cat-mint-200 text-cat-mint-700",
	"bg-cat-peach-200 text-cat-peach-700",
	"bg-cat-rose-200 text-cat-rose-700",
] as const;

export function avatarTint(userId: number | null, name: string): string {
	let seed = userId ?? 0;
	if (userId === null) {
		for (const char of name) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
	}
	return TINTS[Math.abs(seed) % TINTS.length];
}

// Bumped after the user saves or removes their avatar, so every chip of
// theirs on screen fetches the new image instead of reusing the old one.
const revisions = new Map<number, number>();
const listeners = new Set<() => void>();

export function bumpAvatarRevision(userId: number): void {
	revisions.set(userId, Date.now());
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function avatarUrl(userId: number, revision?: number): string {
	return revision
		? `/api/avatars/${userId}?v=${revision}`
		: `/api/avatars/${userId}`;
}

interface Props {
	userId: number | null;
	name: string;
	/** Diameter in px. */
	size: number;
	/** Extra classes, e.g. a white ring for overlapping stacks. */
	className?: string;
	/** Background and text classes; defaults to a pastel picked by user. */
	tintClass?: string;
	/** Shown instead of initials until (or unless) the image loads. */
	fallback?: ReactNode;
	title?: string;
	label?: string;
	/** Overlay such as a presence dot. */
	children?: ReactNode;
}

/**
 * A person's avatar chip: their saved avatar, else their sign-in photo, else
 * tinted initials. The image comes from /api/avatars/:id and only replaces the
 * initials once it has loaded.
 */
export function UserAvatar({
	userId,
	name,
	size,
	className = "",
	tintClass,
	fallback,
	title,
	label,
	children,
}: Props) {
	const revision = useSyncExternalStore(subscribe, () =>
		userId === null ? undefined : revisions.get(userId),
	);
	const src = userId === null ? null : avatarUrl(userId, revision);
	// Keyed by src so a new image starts hidden again without an effect.
	const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
	const [failedSrc, setFailedSrc] = useState<string | null>(null);

	const fontSize = Math.min(12, Math.max(9, Math.round(size * 0.4)));
	const loaded = src !== null && loadedSrc === src;

	return (
		<span
			className={`relative inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${tintClass ?? avatarTint(userId, name)} ${className}`}
			style={{ width: size, height: size, fontSize }}
			title={title}
			aria-label={label}
			aria-hidden={label ? undefined : true}
			role={label ? "img" : undefined}
		>
			{!loaded && (fallback ?? initials(name))}
			{src && failedSrc !== src && (
				<img
					src={src}
					alt=""
					draggable={false}
					onLoad={() => setLoadedSrc(src)}
					onError={() => setFailedSrc(src)}
					className={`absolute inset-0 h-full w-full rounded-full object-cover ${loaded ? "" : "invisible"}`}
				/>
			)}
			{children}
		</span>
	);
}
