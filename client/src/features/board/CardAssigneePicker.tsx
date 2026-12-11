import {
	type KeyboardEvent,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { useTaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import type { PickerOption } from "../../shared/TrackerPropertyPicker";
import { TrackerPropertyPickerPanel } from "../../shared/TrackerPropertyPickerPanel";
import { UserAvatar } from "../../shared/UserAvatar";
import type { CardAssignee } from "./boardTypes";

interface Props {
	/** The card's saved assignees; kept selectable even if the catalog drops them. */
	assignees: CardAssignee[];
	draft: number[];
	onToggle: (userId: number) => void;
}

interface PickableMember {
	userId: number;
	username: string;
	displayName: string;
}

const messageClass = "px-1 py-2 text-neutral-600 text-sm";

/**
 * Member list for the card's assignee popover. Mounted only while the
 * popover is open, so closed cards never subscribe to the catalogs.
 */
export function CardAssigneePicker({ assignees, draft, onToggle }: Props) {
	const catalogs = useTaskMetadataCatalogs();
	const entry = catalogs.assignee;
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const inputRef = useRef<HTMLInputElement>(null);
	const listboxId = useId();
	const ready = entry.status === "ready";

	useEffect(() => {
		if (!ready) return;
		const frame = requestAnimationFrame(() => inputRef.current?.focus());
		return () => cancelAnimationFrame(frame);
	}, [ready]);

	const members = useMemo<PickableMember[]>(() => {
		const listed: PickableMember[] = ready ? [...entry.items] : [];
		const missing = assignees
			.filter((a) => !listed.some((m) => m.userId === a.id))
			.map((a) => ({
				userId: a.id,
				username: a.username,
				displayName: a.displayName,
			}));
		return [...missing, ...listed];
	}, [assignees, entry, ready]);

	const options = useMemo<PickerOption[]>(() => {
		const q = query.trim().toLowerCase();
		return members
			.filter(
				(m) =>
					!q ||
					m.displayName.toLowerCase().includes(q) ||
					m.username.toLowerCase().includes(q),
			)
			.map((m) => ({
				id: String(m.userId),
				label: m.displayName,
				hint: m.username ? `@${m.username}` : undefined,
				icon: <UserAvatar userId={m.userId} name={m.displayName} size={20} />,
				selected: draft.includes(m.userId),
			}));
	}, [members, query, draft]);

	if (entry.status === "loading") {
		return <p className={messageClass}>Loading members…</p>;
	}
	if (entry.status === "failed") {
		return (
			<div className="flex items-center justify-between gap-2 px-1 py-1">
				<p className="text-neutral-600 text-sm">Couldn't load members.</p>
				<button
					type="button"
					onClick={() => catalogs.retry("assignee")}
					className="rounded-full px-2.5 py-1 text-sm font-semibold text-primary-700 hover:bg-primary-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					Retry
				</button>
			</div>
		);
	}
	if (entry.status === "empty" && members.length === 0) {
		return <p className={messageClass}>No members in this workspace yet.</p>;
	}

	const toggleAt = (index: number) => {
		const option = options[index];
		if (option) onToggle(Number(option.id));
	};

	// Escape is not handled here: the popover captures it to cancel.
	const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			event.preventDefault();
			if (options.length === 0) return;
			const step = event.key === "ArrowDown" ? 1 : -1;
			setActive((i) => (i + step + options.length) % options.length);
			return;
		}
		if (event.key === "Enter") {
			event.preventDefault();
			event.stopPropagation();
			toggleAt(active);
			return;
		}
		if (/^[1-9]$/.test(event.key) && query === "") {
			event.preventDefault();
			toggleAt(Number(event.key) - 1);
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
				searchLabel="Search members"
				listLabel="Workspace members"
				listboxId={listboxId}
				options={options}
				multiple
				active={active}
				onActiveChange={setActive}
				onChoose={(id) => onToggle(Number(id))}
				inputRef={inputRef}
			/>
		</div>
	);
}
