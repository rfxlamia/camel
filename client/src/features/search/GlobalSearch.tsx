import { Search, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import {
	NAV_ITEMS,
	SETTINGS_ITEM,
	visibleNav,
} from "../../layout/sidebar/navItems";
import { closeTaskThen, useOpenTask, useTaskLink } from "../../shared/taskLink";
import { Input } from "../../shared/ui";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { useSettingsModal } from "../settings";
import { useSearchResults } from "./useSearchResults";

const OPEN_SEARCH = "camel:open-search";

type Row = { title: string; href: string; kind: string };

/** Where focus goes when search hands off: the opener, else <main>. */
function focusTarget(opener: HTMLElement | null): HTMLElement | null {
	if (opener?.isConnected) return opener;
	const main = document.querySelector<HTMLElement>("main");
	main?.setAttribute("tabindex", "-1");
	return main;
}

/**
 * Close native dialogs still open behind search (e.g. the board's New task
 * dialog): they sit in the browser's top layer, above the Settings modal.
 * Each gets the same cancel Escape would send; one nobody handles is closed.
 */
function dismissOtherDialogs(except: HTMLDialogElement | null) {
	for (const other of document.querySelectorAll<HTMLDialogElement>(
		"dialog[open]",
	)) {
		if (other === except) continue;
		const cancel = new Event("cancel", { cancelable: true });
		if (other.dispatchEvent(cancel)) other.close();
	}
}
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
			className="flex w-full min-w-0 items-center gap-2 rounded-pill border border-line bg-surface px-2.5 py-2 text-sm text-muted shadow-sm focus-visible:outline-2 focus-visible:outline-focus"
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
		taskLink = useTaskLink(),
		openTask = useOpenTask();
	const remote = useSearchResults(open, activeWorkspaceId, query);
	const { openSettings } = useSettingsModal();
	const term = query.trim().toLowerCase();
	const pages = visibleNav(NAV_ITEMS, focusModeEnabled, hasActiveFocusSession)
		.filter(
			(page) =>
				page.label.toLowerCase().includes(term) ||
				page.searchTerms?.includes(term),
		)
		.map((page) => ({ title: page.label, href: page.to, kind: "page" }));
	const rows: Row[] = [...pages, ...remote.rows];
	const active = Math.min(selected, Math.max(0, rows.length - 1));
	const close = useCallback(() => {
		setOpen(false);
		queueMicrotask(() => {
			focusTarget(opener.current)?.focus({ preventScroll: true });
		});
	}, []);
	const choose = (row: Row) => {
		if (row.href === SETTINGS_ITEM.to) {
			// An opener inside a dismissed dialog is hidden or gone: use <main>.
			const openerDialog = opener.current?.closest("dialog") ?? null;
			const openerDismissed =
				openerDialog !== null && openerDialog !== dialog.current;
			const show = () => {
				dismissOtherDialogs(dialog.current);
				openSettings("profile", {
					returnFocusTo: focusTarget(openerDismissed ? null : opener.current),
				});
			};
			// A task drawer may first ask about its draft (#600).
			if (closeTaskThen(show)) {
				close();
				return;
			}
			// Settings is a modal over this page, not a route. Skip close():
			// its focus restore would run after the modal took focus.
			show();
			setOpen(false);
			return;
		}
		openTask(row.href);
		close();
	};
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
			className="m-auto w-11/12 max-w-xl rounded-xl border border-line bg-elevated p-4 text-content shadow-lg backdrop:bg-body/40"
		>
			<div className="flex items-start justify-between gap-3">
				<div>
					<h2 id={`${id}-title`} className="text-base font-semibold">
						Search
					</h2>
					<p className="text-xs text-muted">
						Tasks and projects in {activeWorkspace?.name ?? "this workspace"},
						plus app pages
					</p>
				</div>
				<button
					type="button"
					aria-label="Close search"
					onClick={close}
					className="rounded-md p-1.5 text-muted focus-visible:outline-2 focus-visible:outline-focus"
				>
					<X size={18} aria-hidden />
				</button>
			</div>
			<Input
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
						choose(rows[active]);
					}
				}}
				className="my-3 w-full"
			/>
			{remote.loading && (
				<p role="status" className="py-2 text-sm text-muted">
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
							{...taskLink(row.href)}
							onMouseMove={() => setSelected(index)}
							onFocus={() => setSelected(index)}
							onClick={(event) => {
								if (row.href !== SETTINGS_ITEM.to) return close();
								event.preventDefault();
								choose(row);
							}}
							className={`flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-focus ${index === active ? "bg-cat-lavender-100" : "hover:bg-subtle"}`}
						>
							<span className="truncate">{row.title}</span>
							<span className="text-xs capitalize text-muted">{row.kind}</span>
						</Link>
					</li>
				))}
			</ul>
			{!rows.length && !remote.loading && !remote.error && (
				<p className="py-5 text-center text-sm text-muted">
					No results. Try another search.
				</p>
			)}
		</dialog>
	);
}
