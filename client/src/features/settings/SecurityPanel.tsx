import { useEffect, useState } from "react";
import { api } from "../../api";
import { buttonPrimaryClass } from "../../shared/atomClasses";
import { PasswordSettings } from "./PasswordSettings";

type Sessions = Awaited<ReturnType<typeof api.listSessions>>["sessions"];
export function SecurityPanel() {
	const [sessions, setSessions] = useState<Sessions | null>(null);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	useEffect(() => {
		let live = true;
		api.listSessions().then(
			({ sessions }) => {
				if (live) setSessions(sessions);
			},
			() => {
				if (live) setError("Could not load sessions.");
			},
		);
		return () => {
			live = false;
		};
	}, []);
	async function revoke(id: string) {
		setBusy(true);
		setError("");
		try {
			await api.revokeSession(id);
			setSessions((rows) => rows?.filter((row) => row.id !== id) ?? null);
		} catch {
			setError("Could not sign out this session. Please try again.");
		} finally {
			setBusy(false);
		}
	}
	return (
		<>
			<PasswordSettings />
			<section className="space-y-3 text-sm text-content">
				<h4 className="text-base font-semibold">Active sessions</h4>
				{error && <p role="alert">{error}</p>}
				{!sessions && !error && <p role="status">Loading sessions…</p>}
				{sessions?.map((row) => (
					<div
						key={row.id}
						className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-3"
					>
						<div>
							Signed in {new Date(row.createdAt).toLocaleString()}
							<p className="text-xs text-muted">
								Expires {new Date(row.expiresAt).toLocaleString()}
							</p>
						</div>
						{row.current ? (
							<strong>Current session</strong>
						) : (
							<button
								type="button"
								disabled={busy}
								className={buttonPrimaryClass}
								onClick={() => void revoke(row.id)}
							>
								Sign out
							</button>
						)}
					</div>
				))}
			</section>
		</>
	);
}
