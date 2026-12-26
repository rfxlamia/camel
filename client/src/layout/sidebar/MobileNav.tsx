import { LogOut, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { NavLink } from "react-router";
import { FocusRadioActions } from "../../features/focus";
import { MyWorkCountBadge } from "../../features/my-work";
import { SearchButton } from "../../features/search";
import { useSettingsModal } from "../../features/settings";
import { StarredSidebar } from "../../features/starred";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { ModeSwitcher } from "./ModeSwitcher";
import { AGENT_NAV, KANBAN_NAV, SETTINGS_ITEM, visibleNav } from "./navItems";
import { SignOutPopover } from "./SignOutPopover";
import {
	FocusActiveDot,
	focusNavLabel,
	type Mode,
	navLinkClass,
	workspaceOverlayRequired,
} from "./shared";
import { TrashMenu } from "./TrashMenu";
import { WorkspaceSwitcher } from "./WorkspaceSwitcher";

interface MobileNavProps {
	open: boolean;
	onClose: () => void;
	mode: Mode;
	onModeChange: (m: Mode) => void;
}

export function MobileNav({
	open,
	onClose,
	mode,
	onModeChange,
}: MobileNavProps) {
	const workspace = useWorkspace();
	const {
		logout,
		settings,
		focusModeEnabled = false,
		hasActiveFocusSession = false,
	} = workspace;
	const { isOpen: settingsOpen, openSettings } = useSettingsModal();
	// The drawer's trigger, so Settings can hand focus back to it on close.
	const drawerOpenerRef = useRef<HTMLElement | null>(null);
	const [showSignOutPopover, setShowSignOutPopover] = useState(false);
	const [trashOpen, setTrashOpen] = useState(false);
	const dialogRef = useRef<HTMLDialogElement>(null);
	const closeRef = useRef<HTMLButtonElement>(null);
	const workspaceDialogOpen = open && workspaceOverlayRequired(workspace);

	const close = useCallback(() => {
		setShowSignOutPopover(false);
		setTrashOpen(false);
		onClose();
	}, [onClose]);

	useEffect(() => {
		if (!open || workspaceDialogOpen) return;
		const dialog = dialogRef.current;
		if (!dialog) return;
		const opener = document.activeElement;
		drawerOpenerRef.current = opener instanceof HTMLElement ? opener : null;
		dialog.showModal();
		closeRef.current?.focus();
		return () => {
			const active = document.activeElement;
			const restoreFocus = active === document.body || dialog.contains(active);
			dialog.close();
			if (restoreFocus && opener instanceof HTMLElement && opener.isConnected) {
				opener.focus();
			}
		};
	}, [open, workspaceDialogOpen]);

	useEffect(() => {
		if (!open) return;
		if (workspaceDialogOpen) {
			close();
			return;
		}
		const desktop = window.matchMedia("(min-width: 768px)");
		const closeOnDesktop = () => {
			if (desktop.matches) close();
		};
		closeOnDesktop();
		desktop.addEventListener("change", closeOnDesktop);
		return () => desktop.removeEventListener("change", closeOnDesktop);
	}, [open, workspaceDialogOpen, close]);

	const handleSignOut = () => {
		close();
		void logout();
	};

	const activeNav = visibleNav(
		mode === "kanban" ? KANBAN_NAV : AGENT_NAV,
		focusModeEnabled,
		hasActiveFocusSession,
	);

	if (!open || workspaceDialogOpen) return null;
	return (
		<dialog
			ref={dialogRef}
			aria-label="Workspace navigation"
			aria-modal="true"
			onKeyDown={(event) => {
				if (event.key === "Escape") event.stopPropagation();
			}}
			onCancel={(event) => {
				event.preventDefault();
				close();
			}}
			className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-transparent backdrop:bg-transparent md:hidden"
		>
			<div
				className="absolute inset-0 bg-body/40"
				onClick={showSignOutPopover || trashOpen ? undefined : close}
				aria-hidden
			/>
			<div className="absolute inset-y-0 left-0 flex w-64 flex-col bg-surface shadow-lg">
				{/* Header */}
				<div className="flex h-14 items-center justify-between gap-2 border-b border-line px-4">
					<div className="flex min-w-0 flex-1 items-center gap-2">
						<img
							src={settings.logoPath}
							alt={settings.boardName}
							className="h-6 w-6 shrink-0"
						/>
						<span className="truncate text-sm font-medium text-selected-strong">
							{settings.boardName}
						</span>
					</div>
					<button
						ref={closeRef}
						type="button"
						onClick={close}
						aria-label="Close menu"
						className="grid size-11 shrink-0 place-items-center rounded-md text-muted hover:bg-contrast focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
					>
						<X size={18} aria-hidden />
					</button>
				</div>

				<div className="px-3 py-2">
					<SearchButton onOpen={close} />
				</div>
				{/* Mode switcher */}
				<div className="border-b border-line px-3 py-2">
					<ModeSwitcher variant="touch" mode={mode} onSwitch={onModeChange} />
				</div>

				{/* Nav items */}
				<nav
					className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-3"
					aria-label="Main"
				>
					{activeNav.map(({ to, label, icon: Icon }) => {
						const focusActive = to === "/focus" && hasActiveFocusSession;
						const link = (
							<NavLink
								key={to}
								to={to}
								onClick={close}
								aria-label={focusActive ? focusNavLabel(true) : undefined}
								className={({ isActive }) =>
									`${navLinkClass({ isActive })} relative min-h-11 text-base`
								}
							>
								<Icon size={20} className="shrink-0" aria-hidden />
								{focusActive && <FocusActiveDot />}
								{label}
								{to === "/my-work" && <MyWorkCountBadge />}
							</NavLink>
						);
						return focusActive ? (
							<div key={to}>
								{link}
								<FocusRadioActions />
							</div>
						) : (
							link
						);
					})}
					<StarredSidebar onNavigate={close} />
				</nav>

				{/* Footer */}
				<div className="shrink-0 border-t border-line p-3 space-y-1">
					<button
						type="button"
						aria-haspopup="dialog"
						onClick={() => {
							const opener = drawerOpenerRef.current;
							close();
							openSettings("profile", { returnFocusTo: opener });
						}}
						className={`${navLinkClass({ isActive: settingsOpen })} w-full min-h-11 text-base`}
					>
						<SETTINGS_ITEM.icon size={20} className="shrink-0" aria-hidden />
						{SETTINGS_ITEM.label}
					</button>

					<TrashMenu
						sheet
						iconSize={20}
						buttonClass={`${navLinkClass({ isActive: false })} w-full min-h-11 text-base`}
						onOpenChange={setTrashOpen}
					/>

					<WorkspaceSwitcher placement="top" renderConfirmation={false} />

					<div className="relative">
						<button
							onClick={() => setShowSignOutPopover((prev) => !prev)}
							className="flex min-h-11 w-full items-center gap-3 rounded-md px-2.5 py-2 text-base text-label hover:bg-contrast hover:text-body focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
						>
							<LogOut size={20} className="shrink-0" aria-hidden />
							Sign out
						</button>
						<SignOutPopover
							open={showSignOutPopover}
							onConfirm={handleSignOut}
							onCancel={() => setShowSignOutPopover(false)}
							placement="top"
						/>
					</div>
				</div>
			</div>
		</dialog>
	);
}
