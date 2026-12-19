import {
	type KeyboardEvent,
	useDeferredValue,
	useMemo,
	useRef,
	useState,
} from "react";
import ProjectIconGlyph, {
	isProjectIconName,
	projectIconNames,
} from "../../shared/ProjectIconGlyph";
import { Input } from "../../shared/ui";
import {
	filterIconNames,
	iconLabel,
	normalizeIconQuery,
	STARTER_ICON_NAMES,
} from "./projectIconSearch";

const STARTERS: string[] = STARTER_ICON_NAMES.filter(isProjectIconName);

export interface ProjectIconPickerProps {
	id: string;
	value: string | null;
	onSelect: (name: string) => void;
	onRemove: () => void;
	onClose: () => void;
}

function statusText(
	query: string,
	shown: number,
	total: number,
	searching: boolean,
): string {
	if (!searching) return `Popular icons — type to search all ${total}`;
	if (total === 0) return `No icons match “${query.trim()}”`;
	if (shown < total) {
		return `Showing ${shown} of ${total} — keep typing to narrow`;
	}
	return `${total} ${total === 1 ? "icon" : "icons"}`;
}

/** Searchable grid of Lucide icons. Load it lazily: it pulls in the full name map. */
export default function ProjectIconPicker({
	id,
	value,
	onSelect,
	onRemove,
	onClose,
}: ProjectIconPickerProps) {
	const [query, setQuery] = useState("");
	const deferredQuery = useDeferredValue(query);
	const gridRef = useRef<HTMLDivElement>(null);
	const searching = normalizeIconQuery(deferredQuery) !== "";
	const { results, total } = useMemo(
		() =>
			searching
				? filterIconNames(projectIconNames, deferredQuery)
				: { results: STARTERS, total: projectIconNames.length },
		[searching, deferredQuery],
	);

	const handlePanelKeyDown = (e: KeyboardEvent) => {
		if (e.key !== "Escape") return;
		// Handled here so the enclosing modal's Escape listener ignores it.
		e.preventDefault();
		e.stopPropagation();
		onClose();
	};

	const handleSearchKeyDown = (e: KeyboardEvent) => {
		if (e.key === "Enter") {
			e.preventDefault();
			if (results[0]) onSelect(results[0]);
		} else if (e.key === "ArrowDown") {
			e.preventDefault();
			gridRef.current?.querySelector("button")?.focus();
		}
	};

	return (
		<div
			id={id}
			onKeyDown={handlePanelKeyDown}
			className="mt-2 rounded-md border border-neutral-200 bg-white p-2"
		>
			<label htmlFor={`${id}-search`} className="sr-only">
				Search icons
			</label>
			<Input
				id={`${id}-search`}
				type="text"
				value={query}
				onChange={(e) => setQuery(e.target.value)}
				onKeyDown={handleSearchKeyDown}
				placeholder="Search icons…"
				autoFocus
				variant="compact"
				className="w-full"
			/>
			<p
				role="status"
				aria-live="polite"
				className="mt-2 px-1 text-neutral-600 text-xs"
			>
				{statusText(deferredQuery, results.length, total, searching)}
			</p>
			<div
				ref={gridRef}
				role="group"
				aria-label="Icons"
				className="mt-1 grid max-h-56 grid-cols-8 gap-1 overflow-y-auto"
			>
				{results.map((name) => (
					<button
						key={name}
						type="button"
						aria-label={iconLabel(name)}
						aria-pressed={name === value}
						title={iconLabel(name)}
						onClick={() => onSelect(name)}
						className="grid size-10 place-items-center rounded-sm text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 aria-pressed:bg-primary-100 aria-pressed:text-primary-700 motion-reduce:transition-none"
					>
						<ProjectIconGlyph name={name} size={18} fallback={null} />
					</button>
				))}
			</div>
			{value && (
				<div className="mt-2 flex justify-end border-neutral-200 border-t pt-2">
					<button
						type="button"
						onClick={onRemove}
						className="rounded-full px-3 py-1.5 text-neutral-600 text-sm transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					>
						Remove icon
					</button>
				</div>
			)}
		</div>
	);
}
