import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../../api";
import { useShowToast } from "../../shared/ToastContext";
import { useWorkspace } from "../../shared/WorkspaceContext";

export type InviteJoinState =
	| { kind: "loading" }
	| { kind: "error" }
	| { kind: "invalid" }
	| {
			// member: ready to open. blocked: Focus blocked the switch.
			// joined says whether they just joined from this page.
			kind: "member" | "blocked";
			workspace: { id: number; name: string };
			joined: boolean;
	  }
	| { kind: "valid"; workspace: { id: number; name: string } };

/** Previews an invite link and joins on request. Opening the page never joins. */
export function useInviteJoin(token: string, onDone: () => void) {
	const { reloadWorkspaces, attemptSwitchWorkspace } = useWorkspace();
	const showToast = useShowToast();
	const [state, setState] = useState<InviteJoinState>({ kind: "loading" });
	const [joining, setJoining] = useState(false);
	const joinLock = useRef(false);
	const latest = useRef(0);

	const load = useCallback(() => {
		const id = ++latest.current;
		setState({ kind: "loading" });
		api
			.previewInviteLink(token)
			.then((res) => {
				if (id !== latest.current) return;
				if (res.status !== "valid") return setState({ kind: "invalid" });
				setState(
					res.alreadyMember
						? { kind: "member", workspace: res.workspace, joined: false }
						: { kind: "valid", workspace: res.workspace },
				);
			})
			.catch(() => {
				if (id === latest.current) setState({ kind: "error" });
			});
	}, [token]);

	useEffect(() => {
		load();
		return () => {
			latest.current++;
		};
	}, [load]);

	const retry = load;

	const enter = useCallback(
		async (workspace: { id: number; name: string }, joined: boolean) => {
			try {
				await reloadWorkspaces();
			} catch {
				if (state.kind === "valid")
					setState({ kind: "member", workspace, joined });
				showToast(
					joined
						? `You joined ${workspace.name}, but we couldn't refresh the workspace list. Try opening it again.`
						: "Couldn't refresh the workspace list. Try again.",
					"error",
				);
				return;
			}
			if (attemptSwitchWorkspace(workspace.id)) return onDone();
			setState({ kind: "blocked", workspace, joined });
		},
		[reloadWorkspaces, attemptSwitchWorkspace, onDone, showToast, state.kind],
	);

	const join = useCallback(async () => {
		if (joinLock.current || state.kind !== "valid") return;
		joinLock.current = true;
		setJoining(true);
		try {
			const ws = await api.joinInviteLink(token);
			await enter({ id: ws.id, name: state.workspace.name }, true);
		} catch (err) {
			if (err instanceof ApiError && err.status === 404) {
				setState({ kind: "invalid" });
			} else if (err instanceof ApiError && err.status === 409) {
				setState({
					kind: "member",
					workspace: state.workspace,
					joined: false,
				});
			} else {
				showToast("Couldn't join the workspace. Try again.", "error");
			}
		} finally {
			joinLock.current = false;
			setJoining(false);
		}
	}, [enter, showToast, state, token]);

	const open = useCallback(() => {
		if (state.kind === "member" || state.kind === "blocked")
			void enter(state.workspace, state.joined);
	}, [enter, state]);

	return { state, joining, join, open, retry };
}
