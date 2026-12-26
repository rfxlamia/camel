// #472 (R6): returning a project to the workspace's columns asks where the cards
// of its own columns go, one workspace column per source column.
import { useState } from "react";
import { type ChosenColumns, movesOf, presetOf } from "./columnReturn";
import { ProjectPreviewNote, ReturnColumns } from "./ProjectPreviewParts";
import type { ColumnReturn, ColumnReturnChoices } from "./projectDeletion";
import TrackerConfirmDialog from "./TrackerConfirmDialog";
import { useProjectPreview } from "./useProjectPreview";

interface Props {
	ariaLabel: string;
	title: string;
	description: string;
	confirmLabel: string;
	load: () => Promise<ColumnReturn>;
	/**
	 * Rejects only when the preview is outdated, which reads it again; every
	 * other outcome is handled by the caller.
	 */
	onConfirm: (choices: ColumnReturnChoices) => Promise<void>;
	/** True when the caller has dealt with a preview that cannot be read. */
	onLoadError?: (err: unknown) => boolean;
	onCancel: () => void;
}

export function ColumnReturnDialog(props: Props) {
	const [chosen, setChosen] = useState<ChosenColumns>({});
	const { preview, note, busy, confirm } = useProjectPreview({
		load: props.load,
		onLoaded: (next) => setChosen(presetOf(next)),
		onLoadError: props.onLoadError,
	});
	const moveColumns = preview && movesOf(preview, chosen);

	return (
		<TrackerConfirmDialog
			ariaLabel={props.ariaLabel}
			title={props.title}
			description={props.description}
			confirmLabel={props.confirmLabel}
			onCancel={props.onCancel}
			onConfirm={async () => {
				if (!moveColumns) return;
				await confirm(({ token }) =>
					props.onConfirm({ confirm: token, moveColumns }),
				);
			}}
			confirmDisabled={busy || !moveColumns}
		>
			<ProjectPreviewNote note={note} />
			{preview?.columns && (
				<ReturnColumns
					columns={preview.columns}
					chosen={chosen}
					onChange={setChosen}
				/>
			)}
		</TrackerConfirmDialog>
	);
}
