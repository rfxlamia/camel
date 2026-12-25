import { Copy, Link2, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../../api";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { useShowToast } from "../../shared/ToastContext";
import { useWorkspace } from "../../shared/WorkspaceContext";
import type { InviteLink } from "../workspaces";
import ConfirmActionDialog from "./ConfirmActionDialog";
import { inviteLinkUrl } from "./inviteLink";
import { notifyInviteLinks, subscribeInviteLinks } from "./memberSurfaceSync";
import { SettingsSection } from "./SettingsSection";
import { canEditWorkspaceSettings } from "./settingsValidation";

type PendingAction = "regenerate" | "revoke" | null;

function formatExpiry(iso: string): string {
	return new Date(iso).toLocaleDateString(undefined, {
		year: "numeric",
		month: "short",
		day: "numeric",
	});
}

export function InviteLinkSection() {
	const { activeWorkspaceId, activeWorkspace } = useWorkspace();
	const showToast = useShowToast();
	const canEdit = activeWorkspace
		? canEditWorkspaceSettings(activeWorkspace.role)
		: false;
	const [link, setLink] = useState<InviteLink | null>(null);
	const [loaded, setLoaded] = useState(false);
	const [busy, setBusy] = useState(false);
	const [pending, setPending] = useState<PendingAction>(null);
	const sectionRef = useRef<HTMLDivElement>(null);
	const surface = useRef({});
	// Results that arrive after a workspace switch must not touch this view.
	const currentWorkspace = useRef(activeWorkspaceId);
	currentWorkspace.current = activeWorkspaceId;

	const fail = useCallback(
		(err: unknown, fallback: string) =>
			showToast(err instanceof ApiError ? err.message : fallback, "error"),
		[showToast],
	);

	useEffect(() => {
		setLink(null);
		setPending(null);
		if (!canEdit || activeWorkspaceId === null) return;
		let cancelled = false;
		setLoaded(false);
		api
			.getInviteLink(activeWorkspaceId)
			.then((res) => {
				if (!cancelled) setLink(res.link);
			})
			.catch((err: unknown) => {
				if (!cancelled) fail(err, "Couldn't load the invite link.");
			})
			.finally(() => {
				if (!cancelled) setLoaded(true);
			});
		return () => {
			cancelled = true;
		};
	}, [activeWorkspaceId, canEdit, fail]);

	const applyPeerLink = useCallback(() => {
		const workspaceId = activeWorkspaceId;
		if (!canEdit || workspaceId === null) return;
		api
			.getInviteLink(workspaceId)
			.then((res) => {
				if (currentWorkspace.current !== workspaceId) return;
				setLink(res.link);
				setLoaded(true);
			})
			.catch((err: unknown) => {
				if (currentWorkspace.current !== workspaceId) return;
				fail(err, "Couldn't load the invite link.");
			});
	}, [activeWorkspaceId, canEdit, fail]);

	useEffect(
		() => subscribeInviteLinks(surface.current, applyPeerLink),
		[applyPeerLink],
	);

	async function copy(url: string) {
		try {
			await navigator.clipboard.writeText(url);
			showToast("Invite link copied", "success");
		} catch {
			showToast("Couldn't copy the link. Copy it from the field.", "error");
		}
	}

	async function generate(copyAfter: boolean) {
		const workspaceId = activeWorkspaceId;
		if (workspaceId === null || busy) return;
		setBusy(true);
		try {
			// "Create" keeps a link someone else just made; "Regenerate" replaces.
			const res = await api.createInviteLink(workspaceId, {
				ifMissing: copyAfter,
			});
			if (currentWorkspace.current !== workspaceId) return;
			setLink(res.link);
			notifyInviteLinks(surface.current);
			if (copyAfter) await copy(inviteLinkUrl(res.link.token));
			else showToast("New invite link created", "success");
		} catch (err) {
			fail(err, "Couldn't create the invite link. Try again.");
		} finally {
			setBusy(false);
			setPending(null);
		}
	}

	async function revoke() {
		const workspaceId = activeWorkspaceId;
		if (workspaceId === null || busy) return;
		setBusy(true);
		try {
			await api.revokeInviteLink(workspaceId);
			if (currentWorkspace.current !== workspaceId) return;
			setLink(null);
			notifyInviteLinks(surface.current);
			showToast("Invite link revoked", "success");
		} catch (err) {
			fail(err, "Couldn't revoke the invite link. Try again.");
		} finally {
			setBusy(false);
			setPending(null);
		}
	}

	if (!canEdit) return null;

	const url = link ? inviteLinkUrl(link.token) : "";

	return (
		<SettingsSection title="Invite Link">
			<div ref={sectionRef}>
				<p className="text-sm text-neutral-600 mb-4">
					Anyone with this link can review the workspace and choose to join as a
					Member.
				</p>
				{!loaded ? (
					<p role="status" className="text-sm text-neutral-600">
						Loading…
					</p>
				) : link ? (
					<div className="flex flex-col gap-3">
						<div className="flex flex-col gap-2 sm:flex-row">
							<input
								readOnly
								aria-label="Invite link"
								value={url}
								onFocus={(e) => e.currentTarget.select()}
								className="h-10 w-full min-w-0 flex-1 rounded-md border border-line bg-subtle px-3 text-sm"
							/>
							<button
								type="button"
								onClick={() => void copy(url)}
								className={`${buttonPrimaryClass} sm:h-10`}
							>
								<Copy size={14} aria-hidden /> Copy link
							</button>
						</div>
						<p className="text-xs text-neutral-600">
							Expires {formatExpiry(link.expiresAt)}
						</p>
						<div className="flex flex-wrap gap-2">
							<button
								type="button"
								disabled={busy}
								onClick={() => setPending("regenerate")}
								className={buttonSecondaryClass}
							>
								<RefreshCw size={14} aria-hidden /> Regenerate
							</button>
							<button
								type="button"
								disabled={busy}
								onClick={() => setPending("revoke")}
								className={buttonSecondaryClass}
							>
								<Trash2 size={14} aria-hidden /> Revoke
							</button>
						</div>
					</div>
				) : (
					<button
						type="button"
						disabled={busy}
						onClick={() => void generate(true)}
						className={buttonPrimaryClass}
					>
						<Link2 size={14} aria-hidden /> Create invite link
					</button>
				)}
			</div>
			{pending === "regenerate" && (
				<ConfirmActionDialog
					titleId="invite-link-regenerate-title"
					title="Regenerate invite link?"
					description="The current link stops working immediately. Anyone who has not joined yet needs the new link."
					confirmLabel="Regenerate link"
					busyLabel="Regenerating…"
					confirmAriaLabel="Regenerate link"
					busy={busy}
					onConfirm={() => void generate(false)}
					onCancel={() => setPending(null)}
					fallbackFocusRef={sectionRef}
				/>
			)}
			{pending === "revoke" && (
				<ConfirmActionDialog
					titleId="invite-link-revoke-title"
					title="Revoke invite link?"
					description="The link stops working immediately. You can create a new one at any time."
					confirmLabel="Revoke link"
					busyLabel="Revoking…"
					confirmAriaLabel="Revoke link"
					busy={busy}
					tone="error"
					onConfirm={() => void revoke()}
					onCancel={() => setPending(null)}
					fallbackFocusRef={sectionRef}
				/>
			)}
		</SettingsSection>
	);
}
