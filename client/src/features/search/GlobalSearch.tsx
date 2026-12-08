import { Search, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { NAV_ITEMS } from "../../layout/sidebar/navItems";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { useSearchResults } from "./useSearchResults";

const OPEN_SEARCH = "camel:open-search";
export function SearchButton({
	collapsed = false,
	onOpen,
}: {
	collapsed?: boolean;
	onOpen?: () => void;
}) {
	return (
		<button
			type="button"
			aria-label="Search tasks, projects and pages"
			aria-haspopup="dialog"
			title="Search (Cmd+K / Ctrl+K)"
			onClick={() => {
				window.dispatchEvent(new Event(OPEN_SEARCH));
				onOpen?.();
			}}
			className="flex w-full min-w-0 items-center gap-2 rounded-full border border-neutral-200 bg-white px-2.5 py-2 text-sm text-neutral-600 shadow-sm focus-visible:outline-2 focus-visible:outline-primary-600"
		>
			<Search size={16} className="shrink-0" aria-hidden />
			<span
				className={collapsed ? "sr-only" : "min-w-0 flex-1 truncate text-left"}
			>
				Search tasks…
			</span>
			{!collapsed && (
				<kbd className="hidden shrink-0 text-xs lg:inline">⌘K</kbd>
			)}
		</button>
	);
}
export function GlobalSearch() {
	const {
		activeWorkspaceId,
		activeWorkspace,
		focusModeEnabled,
		hasActiveFocusSession,
	} = useWorkspace();
	const [open, setOpen] = useState(false),
		[query, setQuery] = useState(""),
		[selected, setSelected] = useState(0);
	const dialog = useRef<HTMLDialogElement>(null),
		opener = useRef<HTMLElement | null>(null);
	const id = useId(),
		navigate = useNavigate();
	const remote = useSearchResults(open, activeWorkspaceId, query);
	const term = query.trim().toLowerCase();
	const pages = [
		...NAV_ITEMS,
		...(focusModeEnabled && hasActiveFocusSession
			? [{ to: "/focus", label: "Focus" }]
			: []),
	]
		.filter((page) => page.label.toLowerCase().includes(term))
		.map((page) => ({ title: page.label, href: page.to, kind: "page" }));
	const rows = [...pages, ...remote.rows];
	const active = Math.min(selected, Math.max(0, rows.length - 1));
	const close = useCallback(() => {
		setOpen(false);
		queueMicrotask(() => {
			const trigger = opener.current;
			if (trigger?.isConnected) {
				trigger.focus({ preventScroll: true });
				return;
			}
			const main = document.querySelector<HTMLElement>("main");
			main?.setAttribute("tabindex", "-1");
			main?.focus({ preventScroll: true });
		});
	}, []);
	useEffect(() => {
		const show = () => {
			opener.current =
				document.activeElement instanceof HTMLElement
					? document.activeElement
					: null;
			setQuery("");
			setSelected(0);
			setOpen(true);
		};
		const key = (event: KeyboardEvent) => {
			if (
				event.isComposing ||
				event.key.toLowerCase() !== "k" ||
				(!event.metaKey && !event.ctrlKey)
			)
				return;
			event.preventDefault();
			if (open) close();
			else show();
		};
		window.addEventListener("keydown", key);
		window.addEventListener(OPEN_SEARCH, show);
		return () => {
			window.removeEventListener("keydown", key);
			window.removeEventListener(OPEN_SEARCH, show);
		};
	}, [open, close]);
	useEffect(() => {
		if (!open) return;
		const element = dialog.current;
		if (!element) return;
		element.showModal();
		element.querySelector<HTMLInputElement>("input")?.focus();
		return () => {
			if (element.open) element.close();
		};
	}, [open]);
	if (!open) return null;
	return (
		<dialog
			ref={dialog}
			role="dialog"
			aria-modal="true"
			aria-labelledby={`${id}-title`}
			onCancel={(event) => {
				event.preventDefault();
				close();
			}}
			onKeyDown={(event) => {
				if (event.key === "Escape") {
					event.preventDefault();
					event.stopPropagation();
					close();
				}
			}}
			className="m-auto w-11/12 max-w-xl rounded-xl border border-neutral-200 bg-white p-4 text-ink shadow-lg backdrop:bg-neutral-900/40"
		>
			<div className="flex items-start justify-between gap-3">
				<div>
					<h2 id={`${id}-title`} className="text-base font-semibold">
						Search
					</h2>
					<p className="text-xs text-neutral-600">
						Tasks and projects in {activeWorkspace?.name ?? "this workspace"},
						plus app pages
					</p>
				</div>
				<button
					type="button"
					aria-label="Close search"
					onClick={close}
					className="rounded-md p-1.5 text-neutral-600 focus-visible:outline-2 focus-visible:outline-primary-600"
				>
					<X size={18} aria-hidden />
				</button>
			</div>
			<input
				role="combobox"
				aria-label="Search tasks, projects and pages"
				aria-expanded="true"
				aria-autocomplete="list"
				aria-controls={`${id}-results`}
				aria-activedescendant={
					rows.length ? `${id}-option-${active}` : undefined
				}
				placeholder="Search tasks…"
				value={query}
				maxLength={120}
				onChange={(event) => {
					setQuery(event.target.value);
					setSelected(0);
				}}
				onKeyDown={(event) => {
					if (event.key === "ArrowDown" || event.key === "ArrowUp") {
						event.preventDefault();
						setSelected(
							rows.length
								? (active + (event.key === "ArrowDown" ? 1 : rows.length - 1)) %
										rows.length
								: 0,
						);
					}
					if (event.key === "Enter" && rows[active]) {
						event.preventDefault();
						navigate(rows[active].href);
						close();
					}
				}}
				className="my-3 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-primary-600 focus:ring-2 focus:ring-primary-100"
			/>
			{remote.loading && (
				<p role="status" className="py-2 text-sm text-neutral-600">
					Searching…
				</p>
			)}
			{remote.error && (
				<p role="alert" className="py-2 text-sm text-error-900">
					Couldn't search right now. Try again.
				</p>
			)}
			<ul
				role="listbox"
				id={`${id}-results`}
				aria-label="Search results"
				className="max-h-80 space-y-1 overflow-y-auto"
			>
				{rows.map((row, index) => (
					<li key={`${row.kind}:${row.href}`} role="presentation">
						<Link
							role="option"
							aria-selected={index === active}
							id={`${id}-option-${index}`}
							to={row.href}
							onMouseMove={() => setSelected(index)}
							onFocus={() => setSelected(index)}
							onClick={close}
							className={`flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-primary-600 ${index === active ? "bg-cat-lavender-100" : "hover:bg-neutral-100"}`}
						>
							<span className="truncate">{row.title}</span>
							<span className="text-xs capitalize text-neutral-600">
								{row.kind}
							</span>
						</Link>
					</li>
				))}
			</ul>
			{!rows.length && !remote.loading && !remote.error && (
				<p className="py-5 text-center text-sm text-neutral-600">
					No results. Try another search.
				</p>
			)}
		</dialog>
	);
}
