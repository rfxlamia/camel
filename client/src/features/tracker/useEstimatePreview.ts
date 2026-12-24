import { useRef, useState } from "react";
import type { ItemEstimate } from "./trackerTypes";
import { refusalOf } from "./useItemEstimate";

export interface PreviewProps {
	/** The estimate when the dialog opened. */
	opened: ItemEstimate;
	/** Loads the estimate again; null when that fails. */
	reload: () => Promise<ItemEstimate | null>;
	/** Gets the saved estimate; the dialog closes. */
	onSaved: (estimate: ItemEstimate) => void;
	/** The estimate changed so that this makes no sense any more. */
	onImpossible: (reason: string) => void;
	onClose: () => void;
}

/**
 * A preview that someone confirms. It keeps the estimate it was opened with, so
 * that nothing changes under their hand; the server refuses an outdated one,
 * and then the preview is made again.
 */
export function useEstimatePreview(
	{ opened, reload, onSaved, onImpossible }: PreviewProps,
	possible: (estimate: ItemEstimate) => boolean,
) {
	const [estimate, setEstimate] = useState(opened);
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const savingRef = useRef(false);

	const confirm = async (send: (token: string) => Promise<ItemEstimate>) => {
		if (savingRef.current) return;
		savingRef.current = true;
		setSaving(true);
		setError(null);
		try {
			onSaved(await send(estimate.token));
		} catch (err) {
			const refusal = refusalOf(err);
			const fresh = refusal && (await reload());
			if (fresh && !possible(fresh)) {
				onImpossible(refusal.message);
				return;
			}
			if (fresh) setEstimate(fresh);
			setError(
				!refusal
					? "Couldn't save the estimate. Check your connection and try again."
					: refusal.code !== "estimate_changed"
						? refusal.message
						: fresh
							? "This estimate changed. Check the new preview, then confirm again."
							: "This estimate changed, and the new one couldn't be loaded. Try again.",
			);
		} finally {
			savingRef.current = false;
			setSaving(false);
		}
	};

	return { estimate, error, setError, saving, confirm };
}
