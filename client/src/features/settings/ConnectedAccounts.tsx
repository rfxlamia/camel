import { useEffect, useState } from "react";
import { api } from "../../api";
import { buttonPrimaryClass } from "../../shared/atomClasses";

const labels = { google: "Google", github: "GitHub" };
export function ConnectedAccounts() {
	const [data, setData] = useState<Awaited<
		ReturnType<typeof api.getConnections>
	> | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	async function change(provider: keyof typeof labels) {
		if (!data || busy) return;
		setBusy(true);
		setError("");
		try {
			if (data[provider]) {
				await api.disconnectAccount(provider);
				setData(await api.getConnections());
			} else {
				const { url } = await api.connectAccount(provider);
				window.location.assign(url);
			}
		} catch (err) {
			setError(
				err instanceof Error && err.message
					? err.message
					: "Could not update account. Please retry.",
			);
		} finally {
			setBusy(false);
		}
	}
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		if (failed) return;
		let live = true;
		api.getConnections().then(
			(value) => {
				if (live) setData(value);
			},
			() => {
				if (live) setFailed(true);
			},
		);
		return () => {
			live = false;
		};
	}, [failed]);
	return (
		<section className="space-y-4 text-sm text-content">
			<p className="text-muted">
				These accounts let you sign in to Camel. Manage GitHub issue sync in
				your workspace.
			</p>
			{error && <p role="alert">{error}</p>}
			{failed ? (
				<p role="alert">
					Could not load accounts.{" "}
					<button
						type="button"
						className="underline"
						onClick={() => {
							setFailed(false);
						}}
					>
						Retry
					</button>
				</p>
			) : !data ? (
				<p role="status">Loading accounts…</p>
			) : (
				(["google", "github"] as const).map((provider) => (
					<div
						className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3"
						key={provider}
					>
						<strong>{labels[provider]}</strong>
						<span className="text-muted">
							{data[provider] ? "Connected" : "Not connected"}
						</span>
						<button
							type="button"
							className={buttonPrimaryClass}
							disabled={busy}
							aria-label={
								(data[provider] ? "Disconnect " : "Connect ") + labels[provider]
							}
							onClick={() => void change(provider)}
						>
							{data[provider] ? "Disconnect" : "Connect"}
						</button>
					</div>
				))
			)}
		</section>
	);
}
