import { Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "../../api";
import { Input } from "../../shared/ui";
import { trashRowButton } from "./trashRow";
import type { TrashEntry, TrashedProject } from "./trashTypes";
import { TRASH_PAGE_SIZE } from "./trashTypes";

export type Choice = TrashEntry | TrashedProject;
const label = (row: Choice) =>
	"kind" in row ? `${row.key} ${row.title}` : `Project · ${row.name}`;

export function TrashSearch({
	workspaceId,
	busy,
	choose,
}: {
	workspaceId: number;
	busy: boolean;
	choose: (row: Choice | "search" | null) => void;
}) {
	const id = useId();
	const input = useRef<HTMLInputElement>(null);
	const [text, setText] = useState("");
	const [open, setOpen] = useState(false);
	const [offset, setOffset] = useState(0);
	const [active, setActive] = useState(-1);
	const [rows, setRows] = useState<Choice[]>([]);
	const [more, setMore] = useState(false);
	const [status, setStatus] = useState("");
	const query = text.trim();
	useEffect(() => {
		if (!open) return;
		let current = true;
		const timer = setTimeout(async () => {
			try {
				const result = await api.listTrash(workspaceId, offset, query);
				if (!current) return;
				const items = [...(result.projects ?? []), ...result.entries];
				setRows(items);
				setMore(!!result.hasMore);
				setStatus(items.length ? "" : "No matches in Trash.");
			} catch {
				if (current) setStatus("Couldn't search Trash.");
			}
		}, 200);
		return () => {
			current = false;
			clearTimeout(timer);
		};
	}, [workspaceId, query, offset, open]);
	function page(next: number) {
		setRows([]);
		setActive(-1);
		setMore(false);
		setStatus("Searching…");
		setOffset(next);
		input.current?.focus();
	}
	function edit(value: string) {
		setText(value);
		if (value.trim() === query) return;
		page(0);
		setOpen(!!value.trim());
		choose(value.trim() ? "search" : null);
	}
	function select(row: Choice) {
		choose(row);
		setText(label(row));
		setOpen(false);
		setActive(-1);
	}
	function clear() {
		setText("");
		setOpen(false);
		setActive(-1);
		choose(null);
		input.current?.focus();
	}
	return (
		<div className="mt-3">
			<Input
				ref={input}
				role="combobox"
				aria-label="Search Trash"
				placeholder="Search by title, key or project"
				maxLength={256}
				leadingIcon={<Search size={15} />}
				disabled={busy}
				value={text}
				aria-expanded={open}
				aria-controls={open ? id : undefined}
				aria-autocomplete="list"
				aria-activedescendant={
					open && active >= 0 ? `${id}-${active}` : undefined
				}
				trailing={
					text ? (
						<button
							type="button"
							disabled={busy}
							onClick={clear}
							aria-label="Clear search"
							className="rounded p-1 hover:bg-subtle"
						>
							<X size={16} />
						</button>
					) : undefined
				}
				onChange={(e) => edit(e.target.value)}
				onKeyDown={(e) => {
					if (e.nativeEvent.isComposing) return;
					if (e.key === "Escape" && text) {
						e.preventDefault();
						e.stopPropagation();
						clear();
						return;
					}
					if (!open || !rows.length) return;
					if (e.key === "Enter") {
						e.preventDefault();
						select(rows[Math.max(0, active)]!);
					}
					if (e.key === "ArrowDown" || e.key === "ArrowUp") {
						e.preventDefault();
						const next =
							e.key === "ArrowDown"
								? (active + 1) % rows.length
								: active <= 0
									? rows.length - 1
									: active - 1;
						setActive(next);
						document
							.getElementById(`${id}-${next}`)
							?.scrollIntoView?.({ block: "nearest" });
					}
				}}
			/>
			{open && (
				<>
					{status && (
						<p role="status" className="mt-2 text-muted text-sm">
							{status}
						</p>
					)}
					<ul
						role="listbox"
						aria-label="Trash results"
						id={id}
						className="mt-2 max-h-60 overflow-y-auto"
					>
						{rows.map((row, i) => (
							<li
								key={`${"kind" in row ? "card" : "project"}-${row.id}`}
								role="option"
								id={`${id}-${i}`}
								aria-selected={active === i}
								className="cursor-pointer rounded-md px-2 py-2 break-words text-sm hover:bg-subtle aria-selected:bg-subtle"
								onMouseDown={(e) => e.preventDefault()}
								onClick={() => select(row)}
							>
								{label(row)}
							</li>
						))}
					</ul>
					{(more || offset > 0) && (
						<div className="flex justify-between">
							<button
								type="button"
								disabled={!offset}
								className={trashRowButton}
								onClick={() => page(offset - TRASH_PAGE_SIZE)}
							>
								Previous
							</button>
							<button
								type="button"
								disabled={!more}
								className={trashRowButton}
								onClick={() => page(offset + TRASH_PAGE_SIZE)}
							>
								Next
							</button>
						</div>
					)}
				</>
			)}
		</div>
	);
}
