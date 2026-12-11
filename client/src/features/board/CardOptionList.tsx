import {
	type KeyboardEvent,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import type { PickerOption } from "../../shared/TrackerPropertyPicker";
import { TrackerPropertyPickerPanel } from "../../shared/TrackerPropertyPickerPanel";

export type CardOptionListStatus = "loading" | "ready" | "failed" | "empty";

interface Props {
	status: CardOptionListStatus;
	onRetry: () => void;
	/** Every option; the list filters them by label and hint as the user types. */
	options: PickerOption[];
	onChoose: (id: string) => void;
	multiple?: boolean;
	searchLabel: string;
	listLabel: string;
	loadingText: string;
	failedText: string;
	emptyText: string;
}

const messageClass = "px-1 py-2 text-neutral-600 text-sm";

/**
 * Searchable option list for a card's inline picker popover, with the
 * catalog's loading, failed and empty states. Escape is left to the popover,
 * which captures it to cancel.
 */
export function CardOptionList({
	status,
	onRetry,
	options,
	onChoose,
	multiple = false,
	searchLabel,
	listLabel,
	loadingText,
	failedText,
	emptyText,
}: Props) {
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const inputRef = useRef<HTMLInputElement>(null);
	const listboxId = useId();
	const ready = status === "ready";

	// autoFocus misses while the popover is still hidden for measuring.
	useEffect(() => {
		if (!ready) return;
		const frame = requestAnimationFrame(() => inputRef.current?.focus());
		return () => cancelAnimationFrame(frame);
	}, [ready]);

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) return options;
		return options.filter(
			(option) =>
				option.label.toLowerCase().includes(q) ||
				(option.hint?.toLowerCase().includes(q) ?? false),
		);
	}, [options, query]);

	if (status === "loading")
		return <p className={messageClass}>{loadingText}</p>;
	if (status === "failed") {
		return (
			<div className="flex items-center justify-between gap-2 px-1 py-1">
				<p className="text-neutral-600 text-sm">{failedText}</p>
				<button
					type="button"
					onClick={onRetry}
					className="rounded-full px-2.5 py-1 text-sm font-semibold text-primary-700 hover:bg-primary-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					Retry
				</button>
			</div>
		);
	}
	if (status === "empty") return <p className={messageClass}>{emptyText}</p>;

	const chooseAt = (index: number) => {
		const option = filtered[index];
		if (option) onChoose(option.id);
	};

	const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			event.preventDefault();
			if (filtered.length === 0) return;
			const step = event.key === "ArrowDown" ? 1 : -1;
			setActive((i) => (i + step + filtered.length) % filtered.length);
			return;
		}
		if (event.key === "Enter") {
			event.preventDefault();
			event.stopPropagation();
			chooseAt(active);
			return;
		}
		if (/^[1-9]$/.test(event.key) && query === "") {
			event.preventDefault();
			chooseAt(Number(event.key) - 1);
		}
	};

	return (
		<div className="-mx-1 overflow-hidden rounded-md border border-neutral-200">
			<TrackerPropertyPickerPanel
				query={query}
				onQueryChange={(next) => {
					setQuery(next);
					setActive(0);
				}}
				onKeyDown={onKeyDown}
				searchLabel={searchLabel}
				listLabel={listLabel}
				listboxId={listboxId}
				options={filtered}
				multiple={multiple}
				active={active}
				onActiveChange={setActive}
				onChoose={onChoose}
				inputRef={inputRef}
			/>
		</div>
	);
}
