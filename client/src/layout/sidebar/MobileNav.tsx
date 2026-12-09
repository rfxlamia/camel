import { LogOut, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { NavLink } from "react-router";
import { MyWorkCountBadge } from "../../features/my-work";
import { SearchButton } from "../../features/search";
import { StarredSidebar } from "../../features/starred";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { ModeSwitcher } from "./ModeSwitcher";
import { AGENT_NAV, KANBAN_NAV, SETTINGS_ITEM } from "./navItems";
import { SignOutPopover } from "./SignOutPopover";
import { type Mode, navLinkClass } from "./shared";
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
	const {
		activeWorkspaceId,
		createWorkspaceOpen,
		logout,
		pendingInvites,
		pickerRequired,
		remindedInviteIds,
		settings,
		switchConfirm,
	} = useWorkspace();
	const [showSignOutPopover, setShowSignOutPopover] = useState(false);
	const dialogRef = useRef<HTMLDialogElement>(null);
	const closeRef = useRef<HTMLButtonElement>(null);
	const workspaceDialogOpen =
		open &&
		(createWorkspaceOpen ||
			switchConfirm.open ||
			(pickerRequired && activeWorkspaceId === null) ||
			pendingInvites.some((invite) => !remindedInviteIds.includes(invite.id)));

	const close = useCallback(() => {
		setShowSignOutPopover(false);
		onClose();
	}, [onClose]);

	useEffect(() => {
		if (!open || workspaceDialogOpen) return;
		const dialog = dialogRef.current;
		if (!dialog) return;
		const opener = document.activeElement;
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

	const activeNav = mode === "kanban" ? KANBAN_NAV : AGENT_NAV;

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
				className="absolute inset-0 bg-neutral-900/40"
				onClick={showSignOutPopover ? undefined : close}
				aria-hidden
			/>
			<div className="absolute inset-y-0 left-0 flex w-64 flex-col bg-white shadow-lg">
				{/* Header */}
				<div className="flex h-14 items-center justify-between gap-2 border-b border-neutral-200 px-4">
					<div className="flex min-w-0 flex-1 items-center gap-2">
						<img
							src={settings.logoPath}
							alt={settings.boardName}
							className="h-6 w-6 shrink-0"
						/>
						<span className="truncate text-sm font-medium text-primary-900">
							{settings.boardName}
						</span>
					</div>
					<button
						ref={closeRef}
						type="button"
						onClick={close}
						aria-label="Close menu"
						className="grid size-11 shrink-0 place-items-center rounded-md text-neutral-600 hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					>
						<X size={18} aria-hidden />
					</button>
				</div>

				<div className="px-3 py-2">
					<SearchButton onOpen={close} />
				</div>
				{/* Mode switcher */}
				<div className="border-b border-neutral-200 px-3 py-2">
					<ModeSwitcher mode={mode} onSwitch={onModeChange} />
				</div>

				{/* Nav items */}
				<nav
					className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-3"
					aria-label="Main"
				>
					{activeNav.map(({ to, label, icon: Icon }) => (
						<NavLink
							key={to}
							to={to}
							onClick={close}
							className={({ isActive }) =>
								`${navLinkClass({ isActive })} min-h-11 text-base`
							}
						>
							<Icon size={20} className="shrink-0" aria-hidden />
							{label}
							{to === "/my-work" && <MyWorkCountBadge />}
						</NavLink>
					))}
					<StarredSidebar onNavigate={close} />
				</nav>

				{/* Footer */}
				<div className="shrink-0 border-t border-neutral-200 p-3 space-y-1">
					<NavLink
						to={SETTINGS_ITEM.to}
						onClick={close}
						className={({ isActive }) =>
							`${navLinkClass({ isActive })} min-h-11 text-base`
						}
					>
						<SETTINGS_ITEM.icon size={20} className="shrink-0" aria-hidden />
						{SETTINGS_ITEM.label}
					</NavLink>

					<WorkspaceSwitcher placement="top" renderConfirmation={false} />

					<div className="relative">
						<button
							onClick={() => setShowSignOutPopover((prev) => !prev)}
							className="flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-sm text-neutral-700 hover:bg-neutral-200 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
						>
							<LogOut size={18} className="shrink-0" aria-hidden />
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
