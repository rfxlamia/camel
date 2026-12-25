import { X } from "lucide-react";
import {
	type FocusEvent,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { tagClass } from "../../shared/atomClasses";
import { UserAvatar } from "../../shared/UserAvatar";
import { fieldShellClass } from "../../shared/ui";
import type { WorkspaceMember } from "../../types";
import { useAssignmentMarks } from "../workload";

interface Props {
	/** The card being assigned; marks who has no room for it. */
	cardId?: number;
	members: WorkspaceMember[];
	value: number[];
	onChange: (ids: number[]) => void;
}

export function AssigneePicker({ cardId, members, value, onChange }: Props) {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const rootRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const listboxId = useId();
	const marks = useAssignmentMarks({ cardId }, open && cardId !== undefined);

	const memberById = useMemo(
		() => new Map(members.map((m) => [m.userId, m])),
		[members],
	);

	const selected = value
		.map((id) => memberById.get(id))
		.filter((m): m is WorkspaceMember => m !== undefined);

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		const pool = members.filter((m) => !value.includes(m.userId));
		if (!q) return pool;
		return pool.filter(
			(m) =>
				m.displayName.toLowerCase().includes(q) ||
				m.username.toLowerCase().includes(q),
		);
	}, [members, value, query]);

	useEffect(() => {
		if (!open) return;
		const close = () => {
			setOpen(false);
			setQuery("");
		};
		const onPointerDown = (e: MouseEvent) => {
			if (rootRef.current?.contains(e.target as Node)) return;
			close();
		};
		// On document, not the input: focus can sit on a member or, after a chip
		// is removed, on the body. preventDefault keeps the card panel open.
		const onEscape = (e: KeyboardEvent) => {
			if (e.key !== "Escape" || e.defaultPrevented) return;
			e.preventDefault();
			close();
			inputRef.current?.blur();
		};
		document.addEventListener("mousedown", onPointerDown);
		document.addEventListener("keydown", onEscape);
		return () => {
			document.removeEventListener("mousedown", onPointerDown);
			document.removeEventListener("keydown", onEscape);
		};
	}, [open]);

	const addMember = (userId: number) => {
		if (value.includes(userId)) return;
		onChange([...value, userId]);
		setQuery("");
		inputRef.current?.focus();
	};

	const removeMember = (userId: number) => {
		onChange(value.filter((id) => id !== userId));
	};

	// Tabbing out closes. A null target (a removed chip, window blur) does not,
	// nor does an ancestor: a press on something the browser won't focus (plain
	// text, a button in Safari) moves focus to the page's <main> before the click.
	const onBlur = (e: FocusEvent<HTMLDivElement>) => {
		const next = e.relatedTarget;
		if (!(next instanceof Node)) return;
		if (e.currentTarget.contains(next) || next.contains(e.currentTarget))
			return;
		setOpen(false);
		setQuery("");
	};

	if (members.length === 0) {
		return <p className="mt-1 text-sm text-neutral-500">No members</p>;
	}

	return (
		<div ref={rootRef} className="relative mt-1" onBlur={onBlur}>
			<div
				className={`${fieldShellClass()} flex cursor-text flex-wrap items-center gap-1`}
				onClick={() => {
					setOpen(true);
					inputRef.current?.focus();
				}}
			>
				{selected.map((m) => (
					<span
						key={m.userId}
						className="inline-flex max-w-full items-center gap-1 rounded-full bg-primary-100 py-0.5 pr-1 pl-0.5 text-sm text-primary-800"
					>
						<UserAvatar userId={m.userId} name={m.displayName} size={24} />
						<span className="max-w-24 truncate">{m.displayName}</span>
						<button
							type="button"
							className="rounded-full p-0.5 text-primary-600 hover:bg-primary-200 hover:text-primary-800 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-600"
							aria-label={`Remove ${m.displayName}`}
							onClick={(e) => {
								e.stopPropagation();
								removeMember(m.userId);
							}}
						>
							<X size={12} strokeWidth={2.5} aria-hidden />
						</button>
					</span>
				))}
				<input
					ref={inputRef}
					type="text"
					value={query}
					role="combobox"
					aria-expanded={open}
					aria-controls={listboxId}
					aria-autocomplete="list"
					placeholder={selected.length === 0 ? "Search members…" : "Add…"}
					className="min-w-16 flex-1 border-0 bg-transparent py-1 text-sm text-content placeholder:text-muted focus:outline-none"
					onChange={(e) => {
						setQuery(e.target.value);
						setOpen(true);
					}}
					onFocus={() => setOpen(true)}
					onKeyDown={(e) => {
						if (e.key === "Backspace" && query === "" && value.length > 0) {
							removeMember(value[value.length - 1]);
						}
					}}
				/>
			</div>

			{open && (
				<div className="absolute z-50 mt-1 w-full overflow-hidden rounded-md border border-neutral-200 bg-white shadow-lg">
					<ul
						id={listboxId}
						role="listbox"
						aria-label="Workspace members"
						className="max-h-48 overflow-y-auto overscroll-contain py-1"
					>
						{filtered.length === 0 ? (
							<li className="px-3 py-2 text-sm text-neutral-500">
								{query.trim() ? "No matching members" : "Everyone is assigned"}
							</li>
						) : (
							filtered.map((m) => (
								<li key={m.userId} role="presentation">
									<button
										type="button"
										role="option"
										className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-neutral-900 hover:bg-neutral-100 focus-visible:bg-neutral-100 focus-visible:outline-none"
										onClick={() => addMember(m.userId)}
									>
										<UserAvatar
											userId={m.userId}
											name={m.displayName}
											size={28}
										/>
										<span className="min-w-0 flex-1">
											<span className="block truncate font-medium">
												{m.displayName}
											</span>
											{marks.has(m.userId) && (
												<span
													className={`${tagClass} whitespace-nowrap bg-warning-100 text-warning-900`}
												>
													{marks.get(m.userId)}
												</span>
											)}
										</span>
										<span className="shrink-0 text-xs text-neutral-500">
											@{m.username}
										</span>
									</button>
								</li>
							))
						)}
					</ul>
				</div>
			)}
		</div>
	);
}
