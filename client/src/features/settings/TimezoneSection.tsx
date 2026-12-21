import { useEffect, useState } from "react";
import { api } from "../../api";
import { buttonPrimaryClass } from "../../shared/atomClasses";
import { Select } from "../../shared/ui";

const zones = Intl.supportedValuesOf("timeZone");
export function TimezoneSection({
	workspaceId,
	canEdit,
}: {
	workspaceId: number;
	canEdit: boolean;
}) {
	const [saved, setSaved] = useState("");
	const [choice, setChoice] = useState("");
	const [status, setStatus] = useState<
		"loading" | "ready" | "saving" | "saved" | "failed" | "loadError"
	>("loading");
	useEffect(() => {
		let live = true;
		api.getTimezone(workspaceId).then(
			({ timezone }) => {
				if (!live) return;
				setChoice(timezone);
				setSaved(timezone);
				setStatus("ready");
			},
			() => {
				if (live) setStatus("loadError");
			},
		);
		return () => {
			live = false;
		};
	}, [workspaceId]);
	async function save() {
		setStatus("saving");
		try {
			const { timezone } = await api.setTimezone(workspaceId, choice);
			setSaved(timezone);
			setChoice(timezone);
			setStatus("saved");
		} catch {
			setStatus("failed");
		}
	}
	return (
		<section className="mb-6 space-y-3 text-sm text-content">
			<h4 className="text-md font-semibold">Workspace timezone</h4>
			<p className="text-muted">
				Sets the start of each day for My Work and due date reminders.
			</p>
			{status === "loadError" ? (
				<p role="alert">Could not load the workspace timezone.</p>
			) : !saved ? (
				<p role="status">Loading timezone…</p>
			) : !canEdit ? (
				<p>{saved}</p>
			) : (
				<div className="flex flex-wrap items-start gap-2">
					<Select
						aria-label="Workspace timezone"
						className="min-w-0 max-w-full"
						value={choice}
						disabled={status === "saving"}
						onChange={(e) => {
							setChoice(e.target.value);
							setStatus("ready");
						}}
					>
						{[...new Set(["UTC", saved, ...zones])].map((value) => (
							<option key={value}>{value}</option>
						))}
					</Select>
					<button
						type="button"
						className={buttonPrimaryClass}
						disabled={status === "saving" || choice === saved}
						onClick={() => void save()}
					>
						Save timezone
					</button>
				</div>
			)}
			{status === "failed" && (
				<p role="alert">Could not save this timezone. Try again.</p>
			)}
			{status === "saved" && <p role="status">Timezone saved.</p>}
		</section>
	);
}
