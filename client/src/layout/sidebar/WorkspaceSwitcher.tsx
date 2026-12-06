import { Check, ChevronDown, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useWorkspace } from "../../shared/WorkspaceContext";
import {
	getInvitePopoverState,
	getSwitchAttemptState,
	workspaceInitials,
} from "../../shared/workspaceSwitcher";
import type { Workspace, WorkspaceInvite } from "../../types";
import { PopoverShell } from "./shared";

/* ------------------------------------------------------------------ */
/*  Workspace avatar                                                   */
/* ------------------------------------------------------------------ */

export function WorkspaceAvatar({
	workspace,
	logoPath,
}: {
	workspace: Workspace;
	logoPath?: string;
}) {
	if (logoPath && logoPath !== "/logo.png") {
		return (
			<img
				src={logoPath}
				alt=""
				className="h-6 w-6 shrink-0 rounded object-cover"
			/>
		);
	}
	return (
		<span
			className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-primary-100 text-[10px] font-semibold text-primary-800"
			aria-hidden
		>
			{workspaceInitials(workspace.name)}
		</span>
	);
}

/* ------------------------------------------------------------------ */
/*  Workspace switcher                                                 */
/* ------------------------------------------------------------------ */

interface WorkspaceSwitcherProps {
	collapsed?: boolean;
	placement?: "right" | "top";
	renderConfirmation?: boolean;
}

export function WorkspaceSwitchConfirmation({
	placement = "right",
	onConfirm,
}: {
	placement?: "right" | "top";
	onConfirm?: () => void;
}) {
	const { switchConfirm, confirmPendingSwitch, cancelPendingSwitch } =
		useWorkspace();

	return (
		<PopoverShell
			open={switchConfirm.open}
			onCancel={cancelPendingSwitch}
			placement={placement}
			ariaLabel="Confirm workspace switch"
		>
			<p className="text-sm font-medium text-neutral-700">Switch workspace?</p>
			<p className="mt-1 text-xs text-neutral-500">
				You have unsaved card edits. They will be discarded.
			</p>
			<div className="mt-3 flex gap-2">
				<button
					type="button"
					onClick={cancelPendingSwitch}
					className="flex-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					Cancel
				</button>
				<button
					type="button"
					onClick={() => {
						confirmPendingSwitch();
						onConfirm?.();
					}}
					className="flex-1 bg-ink px-2.5 py-1.5 text-xs text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					Switch
				</button>
			</div>
		</PopoverShell>
	);
}

export function WorkspaceSwitcher({
	collapsed = false,
	placement = "right",
	renderConfirmation = true,
}: WorkspaceSwitcherProps) {
	const {
		activeWorkspace,
		activeWorkspaceId,
		workspaces,
		settings,
		pendingInvites,
		remindedInviteIds,
		hasUnsavedCardEdits,
		hasActiveFocusSession,
		focusSessionHydrated,
		attemptSwitchWorkspace,
		switchConfirm,
		cancelPendingSwitch,
		openCreateWorkspace,
		acceptWorkspaceInvite,
		declineWorkspaceInvite,
	} = useWorkspace();

	const [open, setOpen] = useState(false);
	const [busyInviteId, setBusyInviteId] = useState<number | null>(null);
	useEffect(() => {
		if (!renderConfirmation && switchConfirm.open) setOpen(false);
	}, [renderConfirmation, switchConfirm.open]);
	const rootRef = useRef<HTMLDivElement>(null);

	const handleAcceptInvite = async (invite: WorkspaceInvite) => {
		if (busyInviteId !== null) return;
		setBusyInviteId(invite.id);
		try {
			await acceptWorkspaceInvite(invite);
		} finally {
			setBusyInviteId(null);
		}
	};

	const handleDeclineInvite = async (invite: WorkspaceInvite) => {
		if (busyInviteId !== null) return;
		setBusyInviteId(invite.id);
		try {
			await declineWorkspaceInvite(invite);
		} finally {
			setBusyInviteId(null);
		}
	};

	const invitePopover = getInvitePopoverState({
		switcherOpen: open,
		remindedInviteIds,
		pendingInvites,
	});

	useEffect(() => {
		if (!open) return;
		const onPointerDown = (e: MouseEvent) => {
			if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
				setOpen(false);
				cancelPendingSwitch();
			}
		};
		document.addEventListener("mousedown", onPointerDown);
		return () => document.removeEventListener("mousedown", onPointerDown);
	}, [open, cancelPendingSwitch]);

	const selectWorkspace = (id: number) => {
		const state = getSwitchAttemptState({
			activeWorkspaceId,
			targetWorkspaceId: id,
			hasUnsavedCardEdits,
			hasActiveFocusSession,
			focusSessionHydrated,
		});
		attemptSwitchWorkspace(id);
		if (state.status !== "confirm-required") setOpen(false);
	};

	const labelHidden = collapsed ? "hidden" : "hidden lg:inline";

	if (!activeWorkspace) {
		return (
			<div className="flex min-w-0 flex-1 items-center gap-2 px-1">
				<span className="h-6 w-6 shrink-0 rounded bg-neutral-200" />
				<span className={`truncate text-sm text-primary-900 ${labelHidden}`}>
					Choose workspace
				</span>
			</div>
		);
	}

	return (
		<div ref={rootRef} className="relative min-w-0 flex-1">
			<button
				type="button"
				onClick={() => setOpen((prev) => !prev)}
				aria-expanded={open}
				aria-haspopup="listbox"
				className="flex w-full min-w-0 items-center gap-2 rounded-md px-1 py-1 text-left hover:bg-neutral-900/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
			>
				<WorkspaceAvatar
					workspace={activeWorkspace}
					logoPath={settings.logoPath}
				/>
				<span
					className={`min-w-0 truncate text-sm text-primary-900 ${labelHidden}`}
				>
					{activeWorkspace.name}
				</span>
				<ChevronDown
					size={16}
					className={`shrink-0 text-neutral-600 transition-transform ${open ? "rotate-180" : ""} ${collapsed ? "hidden" : ""}`}
					aria-hidden
				/>
			</button>

			{open && (
				<div
					className="absolute left-0 bottom-full z-50 mb-1 w-56 rounded-md border border-neutral-200 bg-white py-1 shadow-lg"
					role="listbox"
					aria-label="Workspaces"
				>
					{workspaces.map((ws) => (
						<button
							key={ws.id}
							type="button"
							role="option"
							aria-selected={ws.id === activeWorkspaceId}
							onClick={() => selectWorkspace(ws.id)}
							className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${
								ws.id === activeWorkspaceId
									? "bg-primary-100 font-medium text-primary-800"
									: "text-neutral-700 hover:bg-neutral-100"
							}`}
						>
							<WorkspaceAvatar workspace={ws} />
							<span className="min-w-0 truncate">{ws.name}</span>
							{ws.id === activeWorkspaceId && (
								<Check size={14} className="ml-auto shrink-0" aria-hidden />
							)}
						</button>
					))}
					<div className="my-1 border-t border-neutral-200" />
					<button
						type="button"
						onClick={() => {
							setOpen(false);
							openCreateWorkspace();
						}}
						className="flex w-full items-center gap-2 px-3 py-2 text-sm font-medium text-primary-600 hover:bg-primary-100 hover:text-primary-700"
					>
						<Plus size={16} aria-hidden />
						Create workspace
					</button>
				</div>
			)}

			{renderConfirmation && (
				<WorkspaceSwitchConfirmation
					placement={placement}
					onConfirm={() => setOpen(false)}
				/>
			)}

			{invitePopover.visible && (
				<PopoverShell
					open
					onCancel={() => setOpen(false)}
					placement={placement}
					ariaLabel="Pending workspace invites"
				>
					<p className="text-sm font-medium text-neutral-700">
						Pending invites
					</p>
					<ul className="mt-2 space-y-3">
						{invitePopover.invites.map((invite) => {
							const busy = busyInviteId === invite.id;
							return (
								<li key={invite.id} className="space-y-1.5">
									<p className="text-xs text-neutral-600">
										<span className="font-medium text-neutral-800">
											{invite.workspaceName}
										</span>
										<span className="text-neutral-500"> · {invite.role}</span>
									</p>
									<div className="flex gap-1.5">
										<button
											type="button"
											disabled={busy}
											onClick={() => void handleAcceptInvite(invite)}
											className="flex-1 bg-ink px-2 py-1 text-xs text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed"
										>
											{busy ? "…" : "Accept"}
										</button>
										<button
											type="button"
											disabled={busy}
											onClick={() => void handleDeclineInvite(invite)}
											className="flex-1 rounded-full border border-neutral-300 bg-neutral-100 px-2 py-1 text-xs font-medium text-primary-700 hover:bg-neutral-200 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
										>
											Decline
										</button>
									</div>
								</li>
							);
						})}
					</ul>
				</PopoverShell>
			)}
		</div>
	);
}
