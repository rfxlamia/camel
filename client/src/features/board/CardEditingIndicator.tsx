import { useCardEditingContext } from "../../shared/cardEditingContext";
export function CardEditingIndicator({ cardId }: { cardId: number }) {
	const presence = useCardEditingContext();
	if (!presence) return null;
	const editors = presence.editors.filter(
		(row) =>
			row.cardId === cardId &&
			row.userId !== presence.selfId &&
			Date.parse(row.expiresAt) > Date.now(),
	);
	return (
		<>
			{editors.map((editor) => (
				<span
					key={editor.userId}
					className="mb-2 mr-1 inline-flex rounded-full bg-cat-lavender-200 px-2 py-0.5 text-xs font-semibold text-cat-lavender-700"
				>
					{editor.displayName} is editing
				</span>
			))}
		</>
	);
}
