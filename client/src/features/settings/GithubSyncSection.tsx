import { type FormEvent, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../../api";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
	inputBaseClass,
	inputOkClass,
} from "../../shared/atomClasses";
import { useShowToast } from "../../shared/ToastContext";
import { useWorkspace } from "../../shared/WorkspaceContext";
import ConfirmActionDialog from "./ConfirmActionDialog";
import { SettingsSection } from "./SettingsSection";
import type { GithubConnection } from "./settingsTypes";
import { canEditWorkspaceSettings } from "./settingsValidation";

type LoadState =
	| { loaded: false }
	| { loaded: true; connection: GithubConnection | null };

function errorMessage(err: unknown, fallback: string): string {
	return err instanceof ApiError ? err.message : fallback;
}

/** Workspace settings: connect one GitHub repo so its issues become cards (#269). */
export function GithubSyncSection() {
	const { activeWorkspaceId } = useWorkspace();
	// A fresh panel per workspace: a connect or disconnect still in flight
	// when the user switches workspaces can't land in the new one.
	return <GithubSyncPanel key={activeWorkspaceId ?? "none"} />;
}

function GithubSyncPanel() {
	const { activeWorkspace, activeWorkspaceId } = useWorkspace();
	const showToast = useShowToast();
	const toastRef = useRef(showToast);
	toastRef.current = showToast;
	const [state, setState] = useState<LoadState>({ loaded: false });
	const [repo, setRepo] = useState("");
	const [busy, setBusy] = useState(false);
	const [confirmOpen, setConfirmOpen] = useState(false);

	useEffect(() => {
		if (activeWorkspaceId === null) return;
		let ignore = false;
		setState({ loaded: false });
		api
			.getGithubConnection(activeWorkspaceId)
			.then((res) => {
				if (!ignore) setState({ loaded: true, connection: res.connection });
			})
			.catch((err: unknown) => {
				if (ignore) return;
				setState({ loaded: true, connection: null });
				toastRef.current(
					errorMessage(err, "Couldn't load GitHub settings."),
					"error",
				);
			});
		return () => {
			ignore = true;
		};
	}, [activeWorkspaceId]);

	if (!activeWorkspace || activeWorkspaceId === null || !state.loaded) {
		return null;
	}
	const workspaceId = activeWorkspaceId;
	const canEdit = canEditWorkspaceSettings(activeWorkspace.role);
	const { connection } = state;

	async function handleConnect(e: FormEvent) {
		e.preventDefault();
		const name = repo.trim();
		if (!name) return;
		setBusy(true);
		try {
			const res = await api.connectGithubRepo(workspaceId, name);
			setState({ loaded: true, connection: res.connection });
			setRepo("");
			showToast(
				`Connected ${res.connection?.repoFullName ?? name}.`,
				"success",
			);
		} catch (err: unknown) {
			showToast(errorMessage(err, "Couldn't connect the repository."), "error");
		} finally {
			setBusy(false);
		}
	}

	async function handleDisconnect() {
		setBusy(true);
		try {
			await api.disconnectGithubRepo(workspaceId);
			setState({ loaded: true, connection: null });
			showToast("GitHub repository disconnected.", "success");
		} catch (err: unknown) {
			showToast(
				errorMessage(err, "Couldn't disconnect the repository."),
				"error",
			);
		} finally {
			setBusy(false);
			setConfirmOpen(false);
		}
	}

	return (
		<SettingsSection title="GitHub issues">
			<p className="text-sm text-neutral-800">
				{connection
					? `Connected to ${connection.repoFullName} by ${connection.connectedBy.displayName}.`
					: "No repository connected."}
			</p>
			{connection && !connection.active && (
				<p className="text-sm text-warning-900">
					{connection.connectedBy.displayName} is no longer an admin of this
					workspace, so syncing is paused. An admin can disconnect and connect
					the repository again.
				</p>
			)}
			<p className="text-sm text-neutral-600">
				New issues become cards, and closing an issue moves its card to Done.
				The Camel GitHub App must be installed on the repository.
			</p>
			{canEdit && !connection && (
				<form onSubmit={handleConnect} className="flex flex-wrap gap-2">
					<label htmlFor="github-repo" className="sr-only">
						GitHub repository
					</label>
					<input
						id="github-repo"
						type="text"
						value={repo}
						onChange={(e) => setRepo(e.target.value)}
						placeholder="owner/repo"
						disabled={busy}
						className={`${inputBaseClass} ${inputOkClass} min-w-0 flex-1 px-3 py-2 text-sm`}
					/>
					<button
						type="submit"
						disabled={busy || !repo.trim()}
						className={buttonPrimaryClass}
					>
						Connect
					</button>
				</form>
			)}
			{canEdit && connection && (
				<button
					type="button"
					onClick={() => setConfirmOpen(true)}
					className={buttonSecondaryClass}
				>
					Disconnect
				</button>
			)}
			{confirmOpen && connection && (
				<ConfirmActionDialog
					titleId="confirm-github-disconnect-title"
					title="Disconnect GitHub repository?"
					description={`Cards from ${connection.repoFullName} stay on the board but stop following their issues.`}
					confirmLabel="Disconnect"
					busyLabel="Disconnecting…"
					confirmAriaLabel={`Disconnect ${connection.repoFullName}`}
					busy={busy}
					tone="error"
					onConfirm={() => void handleDisconnect()}
					onCancel={() => setConfirmOpen(false)}
				/>
			)}
		</SettingsSection>
	);
}
