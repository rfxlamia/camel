import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../../api";
import { useShowToast } from "../../shared/ToastContext";
import { useWorkspace } from "../../shared/WorkspaceContext";

export type InviteJoinState =
	| { kind: "loading" }
	| { kind: "error" }
	| { kind: "invalid" }
	| { kind: "member"; workspace: { id: number; name: string } }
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
				setState({
					kind: res.alreadyMember ? "member" : "valid",
					workspace: res.workspace,
				});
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
		async (workspaceId: number) => {
			await reloadWorkspaces();
			attemptSwitchWorkspace(workspaceId);
			onDone();
		},
		[reloadWorkspaces, attemptSwitchWorkspace, onDone],
	);

	const join = useCallback(async () => {
		if (joinLock.current || state.kind !== "valid") return;
		joinLock.current = true;
		setJoining(true);
		try {
			const ws = await api.joinInviteLink(token);
			await enter(ws.id);
		} catch (err) {
			if (err instanceof ApiError && err.status === 404) {
				setState({ kind: "invalid" });
			} else if (err instanceof ApiError && err.status === 409) {
				setState({ kind: "member", workspace: state.workspace });
			} else {
				showToast("Couldn't join the workspace. Try again.", "error");
			}
		} finally {
			joinLock.current = false;
			setJoining(false);
		}
	}, [enter, showToast, state, token]);

	const open = useCallback(() => {
		if (state.kind === "member") void enter(state.workspace.id);
	}, [enter, state]);

	return { state, joining, join, open, retry };
}
