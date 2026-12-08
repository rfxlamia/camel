import { useCardEditingContext } from "./cardEditingContext";
export function CardEditingIndicator({
	cardId,
	inline = false,
}: {
	cardId: number;
	inline?: boolean;
}) {
	const presence = useCardEditingContext();
	if (!presence) return null;
	const editors = presence.editors.filter(
		(row) =>
			row.cardId === cardId &&
			row.userId !== presence.selfId &&
			Date.parse(row.expiresAt) > Date.now(),
	);
	if (editors.length === 0) return null;
	const pills = editors.map((editor) => (
		<span
			key={editor.userId}
			className={`rounded-full bg-cat-lavender-200 px-2 py-0.5 text-xs font-semibold text-cat-lavender-700 ${inline ? "min-w-0 truncate" : "mb-2 mr-1 inline-flex"}`}
			title={inline ? `${editor.displayName} is editing` : undefined}
		>
			{editor.displayName} is editing
		</span>
	));
	return inline ? (
		<span className="flex max-w-1/2 shrink-0 items-center gap-1">{pills}</span>
	) : (
		<>{pills}</>
	);
}
