import { Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { createApiRequest } from "../../shared/apiRequest";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { Input, Select, Textarea } from "../../shared/ui";

export type Setup = { id: number; code: string; expires_at: string };
type State =
	| "waiting"
	| "claimed"
	| "approved"
	| "redeemed"
	| "expired"
	| "unknown";
const request = createApiRequest();
const platforms = ["Windows", "macOS", "Linux"];
function detect() {
	const ua = navigator.userAgent;
	return /Windows/i.test(ua) ? "Windows" : /Mac/i.test(ua) ? "macOS" : "Linux";
}
function instructions(os: string, workspaceId: number, code: string) {
	const origin = window.location.origin;
	const tool =
		os === "Windows"
			? "PowerShell and Windows DPAPI"
			: os === "macOS"
				? "Zsh and Keychain"
				: "Bash and secret-tool with an unlocked Secret Service";
	return `Connect Codex CLI to Camel on ${os} using ${tool}. Check Node.js 22+, codex mcp list and the credential store. Keep existing registrations and tool approvals.
Confirm ${origin} is my trusted Camel server. Download ${origin}/downloads/camel-mcp.mjs without redirects to a new permanent file under my home directory outside Git. Stop if it is HTML or the origin is untrusted.
Run node "<absolute script path>" --setup ${origin} ${workspaceId}
Pass this five-minute code as one line via stdin only: ${code}
Keep the process running. Show me the six digits from the installer so I can approve my device in Camel. Never ask for my token or read it from the credential store.
After approval, run the printed codex mcp add command only if its unique name is unused and the path and origin match. Tell me how to restart Codex. Verify board access only if granted. Never change tasks.`;
}
export function DeviceSetup({
	setup,
	workspaceId,
	onDone,
}: {
	setup: Setup;
	workspaceId: number;
	onDone: (issued: boolean) => void;
}) {
	const path = `/workspaces/${workspaceId}/ai-tokens/setup/${setup.id}`;
	const [os, setOS] = useState(detect);
	const [copy, setCopy] = useState<"ready" | "busy" | "manual" | "copied">(
		"ready",
	);
	const [state, setState] = useState<State>("waiting");
	const [pollUntil] = useState(() => performance.now() + 300000);
	const [match, setMatch] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const prompt = instructions(os, workspaceId, setup.code);
	useEffect(() => {
		if (
			state === "expired" ||
			state === "unknown" ||
			state === "redeemed" ||
			busy
		)
			return;
		let live = true;
		let timer: ReturnType<typeof setTimeout>;
		async function poll() {
			try {
				const result = await request<{ state: State }>(path);
				if (!live) return;
				setState(result.state);
			} catch (e) {
				if (!live) return;
				const missing = (e as { status?: number })?.status === 404;
				if (missing || performance.now() >= pollUntil) {
					setState(missing && state !== "approved" ? "expired" : "unknown");
					return;
				}
			}
			timer = setTimeout(poll, 2000);
		}
		void poll();
		return () => {
			live = false;
			clearTimeout(timer);
		};
	}, [path, pollUntil, busy, state]);
	useEffect(() => {
		if (state === "redeemed") onDone(true);
	}, [state, onDone]);
	async function action(cancel: boolean) {
		setBusy(true);
		setError("");
		try {
			await request(
				path,
				cancel
					? { method: "DELETE" }
					: { method: "POST", body: JSON.stringify({ match }) },
				{ userInitiated: true, userAction: "submit" },
			);
			if (cancel) onDone(false);
			else setState("approved");
		} catch {
			setError(
				cancel
					? "Could not cancel. Check the active tokens below."
					: "Check the device code and try again.",
			);
		} finally {
			setBusy(false);
		}
	}
	async function copyPrompt() {
		setCopy("busy");
		try {
			await navigator.clipboard.writeText(prompt);
			setCopy("copied");
		} catch {
			setCopy("manual");
		}
	}
	if (state === "expired" || state === "unknown")
		return (
			<div className="space-y-3">
				<p role="status">
					{state === "unknown"
						? "Could not confirm whether a token was issued."
						: "Setup expired or cancelled."}{" "}
					Check your active tokens before trying again.
				</p>
				<button
					type="button"
					className={buttonSecondaryClass}
					onClick={() => onDone(false)}
				>
					Back to tokens
				</button>
			</div>
		);
	return (
		<section className="space-y-3 rounded-field bg-subtle p-4">
			<h4 className="font-semibold">Connect Codex CLI</h4>
			{state === "waiting" && (
				<>
					<p>
						Paste these instructions into your trusted local agent. Keep this
						window open. Approve your device within five minutes of generating
						the code.
					</p>
					<label className="flex flex-col gap-2">
						Operating system
						<Select
							value={os}
							disabled={copy === "busy"}
							onChange={(e) => {
								setOS(e.target.value);
								setCopy("ready");
							}}
						>
							{platforms.map((p) => (
								<option key={p}>{p}</option>
							))}
						</Select>
					</label>
					<button
						type="button"
						className={buttonPrimaryClass}
						disabled={copy === "busy"}
						onClick={copyPrompt}
					>
						<Copy size={14} aria-hidden />
						Copy setup instructions
					</button>
					{copy === "copied" && <p role="status">Instructions copied.</p>}
					{copy === "manual" && (
						<>
							<p role="status">
								Copy failed. Select and copy the instructions below before
								pasting.
							</p>
							<Textarea
								aria-label="Setup instructions"
								readOnly
								value={prompt}
								rows={6}
								className="w-full"
								onFocus={(e) => e.target.select()}
							/>
						</>
					)}
				</>
			)}
			{state === "claimed" && (
				<>
					<p>
						Only approve a setup you started. Enter the six digits from your
						installer. Cancel if you don’t recognize the request.
					</p>
					<label className="flex flex-col gap-2">
						Device code
						<Input
							inputMode="numeric"
							autoComplete="off"
							maxLength={6}
							value={match}
							onChange={(e) => setMatch(e.target.value)}
						/>
					</label>
					<button
						type="button"
						disabled={busy || !/^\d{6}$/.test(match)}
						className={buttonPrimaryClass}
						onClick={() => action(false)}
					>
						Approve device
					</button>
				</>
			)}
			{state === "approved" && (
				<p role="status">Waiting for the installer to collect the token…</p>
			)}
			{error && <p role="alert">{error}</p>}
			<div>
				<button
					type="button"
					className={buttonSecondaryClass}
					disabled={busy}
					onClick={() => action(true)}
				>
					Cancel setup
				</button>
			</div>
		</section>
	);
}
