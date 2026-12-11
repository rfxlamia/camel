import { Plus } from "lucide-react";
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

/** Lets the user add the typed name to the catalog from the picker. */
export interface CardOptionCreate {
	/** Row text for a typed name, e.g. `Create project "Apollo"`. */
	label: (name: string) => string;
	/** Rejects with an Error whose message is shown in the picker. */
	onCreate: (name: string) => Promise<void>;
}

const CREATE_ID = "__create__";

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
	create?: CardOptionCreate;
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
	create,
}: Props) {
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const [creating, setCreating] = useState(false);
	const [createError, setCreateError] = useState<string | null>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const listboxId = useId();
	// With create, an empty catalog still shows the search so a name can be typed.
	const listStatus = create && status === "empty" ? "ready" : status;
	const ready = listStatus === "ready";

	// autoFocus misses while the popover is still hidden for measuring.
	useEffect(() => {
		if (!ready) return;
		const frame = requestAnimationFrame(() => inputRef.current?.focus());
		return () => cancelAnimationFrame(frame);
	}, [ready]);

	const name = query.trim();
	const filtered = useMemo(() => {
		const q = name.toLowerCase();
		if (!q) return options;
		const matches = options.filter(
			(option) =>
				option.label.toLowerCase().includes(q) ||
				(option.hint?.toLowerCase().includes(q) ?? false),
		);
		const taken = options.some((option) => option.label.toLowerCase() === q);
		if (!create || taken) return matches;
		return [
			...matches,
			{
				id: CREATE_ID,
				label: creating ? "Creating…" : create.label(name),
				icon: <Plus size={14} className="shrink-0" aria-hidden />,
				selected: false,
			},
		];
	}, [options, name, create, creating]);

	const runCreate = async () => {
		if (!create || creating || !name) return;
		setCreating(true);
		setCreateError(null);
		try {
			await create.onCreate(name);
			setQuery("");
			setActive(0);
		} catch (error) {
			setCreateError(
				error instanceof Error && error.message
					? error.message
					: "Couldn't create it. Try again.",
			);
		} finally {
			setCreating(false);
		}
	};

	// The synthetic create row never reaches the caller's onChoose.
	const choose = (id: string) => {
		if (id === CREATE_ID) void runCreate();
		else onChoose(id);
	};

	if (listStatus === "loading")
		return <p className={messageClass}>{loadingText}</p>;
	if (listStatus === "failed") {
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
	if (listStatus === "empty")
		return <p className={messageClass}>{emptyText}</p>;

	const chooseAt = (index: number) => {
		const option = filtered[index];
		if (option) choose(option.id);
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
		<div className="-mx-3">
			<TrackerPropertyPickerPanel
				query={query}
				onQueryChange={(next) => {
					setQuery(next);
					setActive(0);
					setCreateError(null);
				}}
				onKeyDown={onKeyDown}
				searchLabel={searchLabel}
				listLabel={listLabel}
				listboxId={listboxId}
				options={filtered}
				multiple={multiple}
				active={active}
				onActiveChange={setActive}
				onChoose={choose}
				inputRef={inputRef}
			/>
			{create && options.length === 0 && !name && (
				<p className="px-4 pb-2 text-neutral-600 text-sm">{emptyText}</p>
			)}
			{createError && (
				<p role="alert" className="px-4 pb-2 text-error-900 text-sm">
					{createError}
				</p>
			)}
		</div>
	);
}
