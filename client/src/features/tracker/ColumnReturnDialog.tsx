// #472 (R6, R10): where the cards of a project's own columns go, one workspace
// column per source column. Deleting the project and returning it to the
// workspace's columns both ask this.
import { useCallback, useEffect, useRef, useState } from "react";
import { MoveColumnFields } from "../../shared/MoveTaskFields";
import type {
	ProjectDeletion,
	ProjectDeletionChoices,
} from "./projectDeletion";
import TrackerConfirmDialog from "./TrackerConfirmDialog";

interface Props {
	ariaLabel: string;
	title: string;
	description: string;
	confirmLabel?: string;
	load: () => Promise<ProjectDeletion>;
	/**
	 * Rejects only when the preview is outdated, which reads it again; every
	 * other outcome is handled by the caller.
	 */
	onConfirm: (
		preview: ProjectDeletion,
		moveColumns: ProjectDeletionChoices["moveColumns"],
	) => Promise<void>;
	/** True when the caller has dealt with a preview that cannot be read. */
	onLoadError?: (err: unknown) => boolean;
	onCancel: () => void;
}

const presetOf = ({ columns }: ProjectDeletion) =>
	Object.fromEntries(
		(columns?.rows ?? []).flatMap(({ from, suggested }) =>
			suggested === null ? [] : [[from.id, suggested]],
		),
	) as Record<number, number>;

export function ColumnReturnDialog(props: Props) {
	const [preview, setPreview] = useState<ProjectDeletion | null>(null);
	const [chosen, setChosen] = useState<Record<number, number>>({});
	const [note, setNote] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	// A caller's new functions on each render must not read the preview again.
	const latest = useRef(props);
	latest.current = props;

	const load = useCallback(async () => {
		setPreview(null);
		try {
			const next = await latest.current.load();
			setChosen(presetOf(next));
			setPreview(next);
		} catch (err) {
			if (latest.current.onLoadError?.(err)) return;
			setNote("Couldn't read the project. Close and try again.");
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	const rows = preview?.columns?.rows ?? [];
	const confirm = async () => {
		if (!preview) return;
		setBusy(true);
		setNote(null);
		try {
			await props.onConfirm(
				preview,
				rows.map(({ from }) => ({ from: from.id, to: chosen[from.id] })),
			);
		} catch {
			setNote("This project changed in the meantime. Please check again.");
			await load();
		}
		setBusy(false);
	};

	return (
		<TrackerConfirmDialog
			ariaLabel={props.ariaLabel}
			title={props.title}
			description={props.description}
			confirmLabel={props.confirmLabel}
			onCancel={props.onCancel}
			onConfirm={confirm}
			confirmDisabled={
				busy || !preview || rows.some(({ from }) => !chosen[from.id])
			}
		>
			{note && (
				<p role="alert" className="mt-2 text-sm text-warning-900">
					{note}
				</p>
			)}
			{preview?.columns && (
				<>
					<p className="mt-3 text-neutral-600 text-sm">
						Cards of its own columns move to these columns:
					</p>
					<MoveColumnFields
						columns={preview.columns}
						chosen={chosen}
						onChoose={(from, to) =>
							setChosen((now) => ({ ...now, [from]: to }))
						}
					/>
				</>
			)}
		</TrackerConfirmDialog>
	);
}
