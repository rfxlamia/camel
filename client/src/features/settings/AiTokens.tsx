import { useEffect, useRef, useState } from "react";
import { createApiRequest } from "../../shared/apiRequest";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
	inputBaseClass,
	inputOkClass,
} from "../../shared/atomClasses";
import { useWorkspace } from "../../shared/WorkspaceContext";

const permissions = {
	"tasks:read": "Read board",
	"tasks:create": "Create tasks",
	"tasks:update": "Edit tasks and checklists",
	"tasks:move": "Move tasks",
	"comments:write": "Post comments",
	"tasks:delete": "Delete tasks",
};
type Item = { id: number; name: string; expires_at: string; scopes: string[] };
const request = createApiRequest();
export function AiPanel() {
	const { activeWorkspaceId, activeWorkspace } = useWorkspace();
	return activeWorkspaceId ? (
		<>
			<h2 className="text-lg font-semibold">AI Integrations</h2>
			<p className="mb-4 text-sm">
				Access is limited to {activeWorkspace?.name} · Workspace ID{" "}
				{activeWorkspaceId}
			</p>
			<AiTokens key={activeWorkspaceId} workspaceId={activeWorkspaceId} />
		</>
	) : (
		<p>Select a workspace first.</p>
	);
}
export function AiTokens({ workspaceId }: { workspaceId: number }) {
	const path = "/workspaces/" + workspaceId + "/ai-tokens";
	const [items, setItems] = useState<Item[]>([]);
	const [secret, setSecret] = useState<{ id: number; value: string } | null>(
		null,
	);
	const [busy, setBusy] = useState(true);
	const [loadError, setLoadError] = useState("");
	const [error, setError] = useState("");
	useEffect(() => {
		let live = true;
		request<Item[]>(path)
			.then(
				(data) => {
					if (live) setItems(data);
				},
				() => {
					if (live)
						setLoadError("Could not load tokens. Reopen settings to retry.");
				},
			)
			.finally(() => {
				if (live) setBusy(false);
			});
		return () => {
			live = false;
		};
	}, [path]);
	async function change(data: FormData | number) {
		setBusy(true);
		setError("");
		try {
			if (typeof data === "number") {
				await request(
					path + "/" + data,
					{ method: "DELETE" },
					{ userInitiated: true, userAction: "submit" },
				);
				setItems((old) => old.filter((item) => item.id !== data));
				setSecret((current) => (current?.id === data ? null : current));
			} else {
				const result = await request<{ token: string; item: Item }>(
					path,
					{
						method: "POST",
						body: JSON.stringify({
							name: data.get("name"),
							days: Number(data.get("days")),
							scopes: data.getAll("scope"),
						}),
					},
					{ userInitiated: true, userAction: "submit" },
				);
				setSecret({ id: result.item.id, value: result.token });
				setItems((old) => [
					result.item,
					...old.filter((item) => item.id !== result.item.id),
				]);
			}
			try {
				setItems(await request<Item[]>(path));
				setLoadError("");
			} catch {
				setLoadError("Could not load tokens. Reopen settings to retry.");
			}
		} catch {
			setError("Change failed. Select a permission and check your connection.");
		} finally {
			setBusy(false);
		}
	}
	return (
		<div className="space-y-5 text-sm">
			{secret ? (
				<NewToken secret={secret.value} onDone={() => setSecret(null)} />
			) : (
				<form
					className="space-y-4"
					onSubmit={(e) => {
						e.preventDefault();
						void change(new FormData(e.currentTarget));
					}}
				>
					<label className="flex flex-col gap-2">
						Token name
						<input
							name="name"
							required
							maxLength={60}
							placeholder="Codex on my laptop"
							className={inputBaseClass + " " + inputOkClass}
						/>
					</label>
					<label className="flex flex-col gap-2">
						Expires in
						<select
							className={inputBaseClass + " " + inputOkClass}
							name="days"
							defaultValue="30"
						>
							{[7, 30, 90].map((n) => (
								<option key={n} value={n}>
									{n} days
								</option>
							))}
						</select>
					</label>
					<fieldset className="grid gap-2 sm:grid-cols-2">
						<legend className="mb-2 font-semibold">Permissions</legend>
						{Object.entries(permissions).map(([key, label]) => (
							<label key={key} className="flex items-center gap-2">
								<input
									type="checkbox"
									name="scope"
									value={key}
									defaultChecked={key === "tasks:read"}
								/>
								{label}
							</label>
						))}
					</fieldset>
					<button className={buttonPrimaryClass} disabled={busy} type="submit">
						Generate token
					</button>
				</form>
			)}
			{loadError && <p role="alert">{loadError}</p>}
			{error && <p role="alert">{error}</p>}
			<h3 className="font-semibold">Your active tokens</h3>
			<p>
				A password change does not revoke these tokens. Use Revoke on a token to
				disconnect it.
			</p>
			{!items.length && !loadError && (
				<p>{busy ? "Loading…" : "No active tokens in this workspace."}</p>
			)}
			{items.map((item) => (
				<div className="border-t pt-3" key={item.id}>
					<div className="flex items-center justify-between gap-2">
						<strong className="break-all">{item.name}</strong>
						<button
							type="button"
							disabled={busy}
							className={buttonSecondaryClass}
							onClick={() => {
								if (window.confirm("Revoke " + item.name + " immediately?"))
									void change(item.id);
							}}
						>
							Revoke
						</button>
					</div>
					<p>Expires {new Date(item.expires_at).toLocaleDateString()}</p>
					<p className="break-words text-xs">{item.scopes.join(", ")}</p>
				</div>
			))}
		</div>
	);
}

function NewToken({ secret, onDone }: { secret: string; onDone: () => void }) {
	const field = useRef<HTMLInputElement>(null);
	const [status, setStatus] = useState<"ready" | "copied" | "manual">("ready");
	async function copy() {
		try {
			await navigator.clipboard.writeText(secret);
			setStatus("copied");
		} catch {
			field.current?.focus();
			field.current?.select();
			setStatus("manual");
		}
	}
	return (
		<div className="space-y-3">
			<p>Save this token now. You won’t see it again.</p>
			<input
				ref={field}
				className={inputBaseClass + " " + inputOkClass}
				aria-label="New token"
				readOnly
				value={secret}
				onFocus={(e) => e.target.select()}
			/>
			<div className="flex flex-wrap gap-2">
				<button type="button" className={buttonPrimaryClass} onClick={copy}>
					<span aria-live="polite">
						{status === "copied" ? "Copied" : "Copy token"}
					</span>
				</button>
				<button type="button" className={buttonSecondaryClass} onClick={onDone}>
					I saved it
				</button>
			</div>
			{status === "manual" && (
				<p role="status">Copy the selected token manually.</p>
			)}
		</div>
	);
}
