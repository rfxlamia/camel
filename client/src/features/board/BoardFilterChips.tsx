import { Flag, Folder } from "lucide-react";
import {
	type KeyboardEvent,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { labelColorClasses } from "../../shared/labelColors";
import { UserAvatar } from "../../shared/UserAvatar";
import { Chip } from "../../shared/ui";
import type { BoardFilterOption } from "./useBoardFilterOptions";

export type FilterChipKind = "label" | "assignee" | "project" | "sprint";

function chipLeading(
	kind: FilterChipKind,
	option: BoardFilterOption,
	known: boolean,
) {
	if (!known) return undefined;
	if (kind === "assignee")
		return <UserAvatar userId={option.id} name={option.name} size={20} />;
	if (kind === "project")
		return (
			<Folder size={13} className="shrink-0 text-neutral-600" aria-hidden />
		);
	if (kind === "sprint")
		return <Flag size={13} className="shrink-0 text-neutral-600" aria-hidden />;
	return undefined;
}

/**
 * A titled row of single-choice filter chips (#283). Pressing the chosen chip
 * clears it. Arrow keys move between chips; Tab leaves the row.
 */
export function FilterChipGroup({
	heading,
	emptyText,
	kind,
	options,
	value,
	onChange,
}: {
	heading: string;
	emptyText: string;
	kind: FilterChipKind;
	options: BoardFilterOption[];
	value: number | null;
	onChange: (value: number | null) => void;
}) {
	const headingId = useId();
	const listRef = useRef<HTMLDivElement>(null);
	const refocus = useRef(false);
	const [focusId, setFocusId] = useState<number | null>(null);

	// Keep a selection visible even after its option leaves the catalog.
	const missing = value !== null && !options.some((o) => o.id === value);
	const shown = missing
		? [...options, { id: value, name: "Unavailable" }]
		: options;
	const ids = shown.map((option) => option.id);
	const tabId =
		focusId !== null && ids.includes(focusId)
			? focusId
			: (value ?? ids[0] ?? null);

	// Clearing "Unavailable" removes the focused chip; keep focus in the row.
	useLayoutEffect(() => {
		if (!refocus.current) return;
		refocus.current = false;
		listRef.current
			?.querySelector<HTMLButtonElement>('button[tabindex="0"]')
			?.focus();
	});

	// Bring the chosen chip into the row's scroll view, without scrolling the page.
	useEffect(() => {
		const list = listRef.current;
		const chosen = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
		if (list && chosen) list.scrollTop = Math.max(0, chosen.offsetTop - 4);
	}, []);

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const chips = Array.from(
			listRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [],
		);
		const index = chips.indexOf(document.activeElement as HTMLButtonElement);
		if (index < 0) return;
		const last = chips.length - 1;
		let next: number | null = null;
		if (event.key === "ArrowRight" || event.key === "ArrowDown")
			next = index === last ? 0 : index + 1;
		else if (event.key === "ArrowLeft" || event.key === "ArrowUp")
			next = index === 0 ? last : index - 1;
		else if (event.key === "Home") next = 0;
		else if (event.key === "End") next = last;
		if (next === null) return;
		event.preventDefault();
		chips[next]?.focus();
	};

	return (
		<div className="flex flex-col gap-1">
			<div id={headingId} className="px-1 text-xs font-bold text-neutral-700">
				{heading}
			</div>
			{shown.length === 0 ? (
				<p className="px-1 py-1 text-sm text-neutral-600">{emptyText}</p>
			) : (
				// Padding keeps the selection ring and press scale inside the scroller.
				<div
					ref={listRef}
					role="group"
					aria-labelledby={headingId}
					onKeyDown={onKeyDown}
					className="relative flex max-h-28 flex-wrap gap-1.5 overflow-y-auto p-1"
				>
					{shown.map((option) => {
						const selected = option.id === value;
						const known = !(missing && selected);
						const tone =
							kind === "label" && known
								? labelColorClasses(option.colour ?? "")
								: undefined;
						return (
							<Chip
								key={option.id}
								selected={selected}
								tone={tone}
								inset={known && kind === "assignee" ? "leading" : "none"}
								leading={chipLeading(kind, option, known)}
								tabIndex={option.id === tabId ? 0 : -1}
								onFocus={() => setFocusId(option.id)}
								onClick={() => {
									if (!selected) return onChange(option.id);
									refocus.current = !known;
									setFocusId(null);
									onChange(null);
								}}
							>
								{option.name}
							</Chip>
						);
					})}
				</div>
			)}
		</div>
	);
}
