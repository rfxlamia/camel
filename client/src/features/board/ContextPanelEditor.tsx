import type { ReactNode } from "react";
import { useCardEditingLease } from "../../shared/useCardEditingLease";
import { ContextPanelEditorView } from "./ContextPanelEditorView";
import {
	type ContextPanelEditorInput,
	useContextPanelEditor,
} from "./useContextPanelEditor";

export function ContextPanelEditor({
	board,
	card,
	onClose,
	renderFocusEntryButton,
	saveCard,
	children,
}: ContextPanelEditorInput & {
	onClose: () => void;
	children?: ReactNode;
}) {
	const lease = useCardEditingLease(card.id);
	const viewProps = useContextPanelEditor({
		board,
		card,
		renderFocusEntryButton,
		saveCard,
	});
	return (
		<ContextPanelEditorView
			{...viewProps}
			onClose={onClose}
			onEditingStart={lease.focus}
			onEditingInput={lease.begin}
			onEditingEnd={lease.blur}
			save={async () => {
				lease.end();
				await viewProps.save();
			}}
			children={children}
		/>
	);
}
