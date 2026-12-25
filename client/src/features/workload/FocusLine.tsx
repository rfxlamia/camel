import type { MemberCapacity } from "./workloadTypes";

/** What a member is focusing on. No session time: it is not effort (#414). */
export function FocusLine({ focus }: { focus?: MemberCapacity["focus"] }) {
	if (!focus) return null;
	return (
		<p className="truncate text-xs text-neutral-700" title={focus.title}>
			Focusing on <span className="font-medium">{focus.key}</span> {focus.title}
		</p>
	);
}
