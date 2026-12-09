import { useState } from "react";

/** "Add an item" field; keeps the text when the add fails. */
export function ChecklistAddForm({
	onAdd,
}: {
	onAdd: (title: string) => Promise<boolean>;
}) {
	const [text, setText] = useState("");
	const [busy, setBusy] = useState(false);
	const title = text.trim();

	async function add() {
		if (!title || busy) return;
		setBusy(true);
		const ok = await onAdd(title);
		setBusy(false);
		if (ok) setText("");
	}

	return (
		<div className="mt-3 flex gap-2">
			<input
				type="text"
				aria-label="Add an item"
				placeholder="Add an item"
				value={text}
				readOnly={busy}
				maxLength={500}
				onChange={(e) => setText(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === "Enter") {
						e.preventDefault();
						void add();
					}
				}}
				className="min-w-0 flex-1 rounded-md border border-neutral-200 px-3 py-1.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
			/>
			<button
				type="button"
				onClick={() => void add()}
				disabled={!title || busy}
				className="rounded-full border border-neutral-200 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
			>
				Add
			</button>
		</div>
	);
}
