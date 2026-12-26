import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { useShowToast } from "../../shared/ToastContext";
import type { TrackerProject } from "./trackerTypes";

/** Brings an archived project back (#564), then calls `onDone`. */
export function useBringBackProject(
	workspaceId: number | null,
	onDone: () => unknown,
) {
	const showToast = useShowToast();
	const [busy, setBusy] = useState(false);
	const mounted = useRef(true);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	const bringBack = async (project: Pick<TrackerProject, "id" | "name">) => {
		if (busy || workspaceId === null) return;
		setBusy(true);
		const pressed = document.activeElement;
		try {
			await api.unarchiveTrackerProject(workspaceId, project.id);
			showToast(`${project.name} is back.`, "success");
			// The member went on to another page, which loads for itself.
			if (!mounted.current) return;
			await onDone();
			// The pressed button is gone, or about to go.
			const active = document.activeElement;
			if (active === pressed || active === document.body) {
				document.querySelector<HTMLElement>("main")?.focus();
			}
		} catch {
			showToast(
				"Couldn't bring back the project. Check your connection and try again.",
				"error",
			);
		} finally {
			setBusy(false);
		}
	};
	return { busy, bringBack };
}
