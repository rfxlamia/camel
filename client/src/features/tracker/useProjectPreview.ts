import { useCallback, useEffect, useRef, useState } from "react";

/**
 * A preview that a dialog asks about (#472, #564): it is read when the dialog
 * opens, and again when the server says that it is outdated.
 */
export function useProjectPreview<T>(options: {
	load: () => Promise<T>;
	/** Each new preview starts without the choices made for the one before. */
	onLoaded: (preview: T) => void;
	/** True when the caller has dealt with a preview that cannot be read. */
	onLoadError?: (err: unknown) => boolean;
}) {
	const [preview, setPreview] = useState<T | null>(null);
	const [note, setNote] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	// A caller's new functions on each render must not read the preview again.
	const latest = useRef(options);
	latest.current = options;

	const load = useCallback(async () => {
		setPreview(null);
		try {
			const next = await latest.current.load();
			latest.current.onLoaded(next);
			setPreview(next);
		} catch (err) {
			if (latest.current.onLoadError?.(err)) return;
			setNote("Couldn't read the project. Close and try again.");
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	/** `send` rejects only when the preview is outdated. */
	const confirm = async (send: (preview: T) => Promise<void>) => {
		if (!preview || busy) return;
		setBusy(true);
		setNote(null);
		try {
			await send(preview);
		} catch {
			setNote("This project changed in the meantime. Please check again.");
			await load();
		}
		setBusy(false);
	};

	return { preview, note, busy, confirm };
}
