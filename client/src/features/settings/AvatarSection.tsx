import { Shuffle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "../../api";
import {
	buttonGhostClass,
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { useShowToast } from "../../shared/ToastContext";
import { bumpAvatarRevision } from "../../shared/UserAvatar";
import { useWorkspace } from "../../shared/WorkspaceContext";
import type { AvatarConfig, AvatarPartCounts } from "../auth";
import {
	AvatarBackgroundPicker,
	AvatarPartSteppers,
} from "./AvatarPartControls";
import {
	AVATAR_STARTER,
	avatarPreviewUrl,
	randomAvatar,
	stepAvatarPart,
} from "./avatarEditor";
import { SettingsSection } from "./SettingsSection";

const PREVIEW_DELAY_MS = 150;

function sameConfig(a: AvatarConfig | null, b: AvatarConfig): boolean {
	return a !== null && JSON.stringify(a) === JSON.stringify(b);
}

/** Settings area where people build the avatar teammates see on their chips. */
export function AvatarSection() {
	const { user } = useWorkspace();
	const showToast = useShowToast();
	const [counts, setCounts] = useState<AvatarPartCounts | null>(null);
	const [saved, setSaved] = useState<AvatarConfig | null>(null);
	const [draft, setDraft] = useState<AvatarConfig>(AVATAR_STARTER);
	const [preview, setPreview] = useState(() =>
		avatarPreviewUrl(AVATAR_STARTER),
	);
	const [loadFailed, setLoadFailed] = useState(false);
	const [busy, setBusy] = useState(false);

	const load = useCallback(async () => {
		setLoadFailed(false);
		try {
			const data = await api.getAvatar();
			setCounts(data.parts);
			setSaved(data.config);
			setDraft(data.config ?? AVATAR_STARTER);
		} catch {
			setLoadFailed(true);
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	useEffect(() => {
		const timer = setTimeout(
			() => setPreview(avatarPreviewUrl(draft)),
			PREVIEW_DELAY_MS,
		);
		return () => clearTimeout(timer);
	}, [draft]);

	async function handleSave() {
		if (!user) return;
		setBusy(true);
		try {
			const { config } = await api.saveAvatar(draft);
			setSaved(config);
			bumpAvatarRevision(user.id);
			showToast("Avatar saved", "success");
		} catch (err: unknown) {
			showToast(
				err instanceof ApiError
					? err.message
					: "Couldn't save your avatar. Try again.",
				"error",
			);
		} finally {
			setBusy(false);
		}
	}

	async function handleRemove() {
		if (!user) return;
		setBusy(true);
		try {
			await api.removeAvatar();
			setSaved(null);
			bumpAvatarRevision(user.id);
			showToast("Avatar removed", "success");
		} catch {
			showToast("Couldn't remove your avatar. Try again.", "error");
		} finally {
			setBusy(false);
		}
	}

	return (
		<SettingsSection title="Your avatar">
			{loadFailed ? (
				<div className="flex items-center gap-3 text-sm text-neutral-700">
					<p>Couldn't load your avatar.</p>
					<button
						type="button"
						className={buttonGhostClass}
						onClick={() => void load()}
					>
						Try again
					</button>
				</div>
			) : counts === null ? (
				<p role="status" className="text-sm text-neutral-600">
					Loading avatar options…
				</p>
			) : (
				<>
					<div className="flex flex-col gap-6 sm:flex-row">
						<div className="flex flex-col items-center gap-3">
							<img
								src={preview}
								alt="Avatar preview"
								width={160}
								height={154}
								className="h-[154px] w-40 rounded-2xl border border-neutral-200 bg-neutral-50"
							/>
							<button
								type="button"
								className={buttonSecondaryClass}
								onClick={() => setDraft(randomAvatar(counts))}
							>
								<Shuffle size={14} aria-hidden />
								Randomize
							</button>
						</div>
						<div className="min-w-0 flex-1 space-y-4">
							<AvatarPartSteppers
								config={draft}
								counts={counts}
								onStep={(key, delta) =>
									setDraft((current) =>
										stepAvatarPart(current, key, delta, counts),
									)
								}
							/>
							<AvatarBackgroundPicker
								value={draft.bg}
								count={counts.bg}
								onChange={(bg) => setDraft((current) => ({ ...current, bg }))}
							/>
						</div>
					</div>
					<div className="flex flex-wrap items-center gap-3">
						<button
							type="button"
							className={buttonPrimaryClass}
							disabled={busy || sameConfig(saved, draft)}
							onClick={() => void handleSave()}
						>
							Save avatar
						</button>
						{saved && (
							<button
								type="button"
								className={buttonGhostClass}
								disabled={busy}
								onClick={() => void handleRemove()}
							>
								Remove
							</button>
						)}
						<p className="text-xs text-neutral-600">
							{saved
								? "Teammates see this on cards, in the header and in their inbox."
								: "No avatar yet, so your sign-in photo or initials show for now."}
						</p>
					</div>
				</>
			)}
		</SettingsSection>
	);
}
