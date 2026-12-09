import type { MentionCandidate } from "./mentionQuery";

/**
 * Suggestion list under the comment box. Focus stays in the textarea, which
 * points at the active option with aria-activedescendant; options are not
 * tab stops and are chosen on mouse down so the textarea keeps focus.
 */
export function MentionPicker({
	id,
	options,
	activeIndex,
	onChoose,
}: {
	id: string;
	options: MentionCandidate[];
	activeIndex: number;
	onChoose: (member: MentionCandidate) => void;
}) {
	return (
		<ul
			id={id}
			role="listbox"
			aria-label="Mention someone"
			className="mt-1 max-h-48 overflow-auto rounded-md border border-neutral-200 bg-white py-1 shadow-md"
		>
			{options.map((m, i) => (
				<li
					key={m.userId}
					id={`${id}-${m.userId}`}
					role="option"
					aria-selected={i === activeIndex}
					onMouseDown={(e) => {
						e.preventDefault();
						onChoose(m);
					}}
					className={`flex cursor-pointer items-baseline gap-2 px-3 py-1.5 text-sm ${
						i === activeIndex ? "bg-primary-100" : "hover:bg-neutral-100"
					}`}
				>
					<span className="font-medium text-neutral-900">{m.displayName}</span>
					<span className="text-neutral-500">@{m.username}</span>
				</li>
			))}
		</ul>
	);
}
