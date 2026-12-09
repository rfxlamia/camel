import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { type StarKind, type StarredItem, starredApi } from "./starredApi";

interface Value {
	items: StarredItem[];
	/** True once the active workspace's list has resolved (or failed). */
	loaded: boolean;
	busy: boolean;
	error: string | null;
	toggle: (kind: StarKind, id: number) => Promise<void>;
}
const Context = createContext<Value | null>(null);
export const useStarred = () => useContext(Context);
export function StarredProvider({ children }: { children: ReactNode }) {
	const { activeWorkspaceId, user } = useWorkspace();
	const scope = `${user.id}:${activeWorkspaceId}`;
	const [snapshot, setSnapshot] = useState<{
		scope: string;
		items: StarredItem[];
	}>({ scope: "", items: [] });
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const revision = useRef(0);
	const currentScope = useRef(scope);
	currentScope.current = scope;
	const loaded = snapshot.scope === scope;
	const items = loaded ? snapshot.items : [];
	const load = useCallback(async () => {
		if (activeWorkspaceId === null || currentScope.current !== scope) return;
		const request = ++revision.current;
		try {
			const rows = await starredApi.list(activeWorkspaceId);
			if (request === revision.current && currentScope.current === scope) {
				setSnapshot({ scope, items: rows });
				setError(null);
			}
		} catch {
			if (request === revision.current && currentScope.current === scope) {
				setSnapshot({ scope, items: [] });
				setError("Couldn't load starred items. Try again.");
			}
		}
	}, [activeWorkspaceId, scope]);
	useEffect(() => {
		setBusy(false);
		setError(null);
		void load();
		const timer = setInterval(() => void load(), 15000);
		const focus = () => void load();
		window.addEventListener("focus", focus);
		return () => {
			revision.current++;
			clearInterval(timer);
			window.removeEventListener("focus", focus);
		};
	}, [load]);
	const toggle = useCallback(
		async (kind: StarKind, id: number) => {
			if (activeWorkspaceId === null || busy) return;
			setBusy(true);
			setError(null);
			try {
				await starredApi.set(
					activeWorkspaceId,
					kind,
					id,
					!items.some((r) => r.kind === kind && r.targetId === id),
				);
				await load();
			} catch {
				if (currentScope.current === scope)
					setError("Couldn't save your starred items. Try again.");
			} finally {
				if (currentScope.current === scope) setBusy(false);
			}
		},
		[activeWorkspaceId, busy, items, load, scope],
	);
	const value = useMemo(
		() => ({ items, loaded, busy, error, toggle }),
		[items, loaded, busy, error, toggle],
	);
	return <Context.Provider value={value}>{children}</Context.Provider>;
}
