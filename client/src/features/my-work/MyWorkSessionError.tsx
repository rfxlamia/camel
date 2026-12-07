import { AlertTriangle } from "lucide-react";
import { useCallback } from "react";
import { useWorkspace } from "../../shared/WorkspaceContext";

export function SessionErrorState() {
	const { logout } = useWorkspace();
	const handleSignIn = useCallback(async () => {
		try {
			await logout();
		} finally {
			window.location.assign("/login");
		}
	}, [logout]);

	return (
		<div
			data-testid="my-work-session-error"
			className="mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center"
		>
			<AlertTriangle size={22} className="text-warning-500" aria-hidden />
			<h2 className="mt-3 font-semibold text-neutral-900 text-base">
				Your session has expired
			</h2>
			<p role="alert" className="mt-1 max-w-sm text-neutral-600 text-sm">
				Sign in again to see your assigned work.
			</p>
			<button
				type="button"
				onClick={() => void handleSignIn()}
				className="mt-4 inline-flex h-9 items-center bg-ink px-3 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
			>
				Sign in again
			</button>
		</div>
	);
}
