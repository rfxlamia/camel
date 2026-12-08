import { type KeyboardEvent, useState } from "react";

/**
 * Textarea + Comment button. Keeps the text when sending fails so nothing
 * typed is lost; Cmd/Ctrl+Enter sends.
 */
export function CommentComposer({
	onSubmit,
}: {
	onSubmit: (body: string) => Promise<void>;
}) {
	const [text, setText] = useState("");
	const [sending, setSending] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const body = text.trim();

	async function send() {
		if (!body || sending) return;
		setSending(true);
		setError(null);
		try {
			await onSubmit(body);
			setText("");
		} catch {
			setError("Couldn't post your comment. Try again.");
		} finally {
			setSending(false);
		}
	}

	function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
		if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
			e.preventDefault();
			void send();
		}
	}

	return (
		<div className="mt-3">
			<textarea
				aria-label="Write a comment"
				placeholder="Write a comment"
				value={text}
				rows={2}
				onChange={(e) => setText(e.target.value)}
				onKeyDown={onKeyDown}
				className="w-full resize-y rounded-md border border-neutral-200 px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
			/>
			{error && (
				<p role="alert" className="mt-1 text-sm text-error-500">
					{error}
				</p>
			)}
			<div className="mt-2 flex justify-end">
				<button
					type="button"
					onClick={() => void send()}
					disabled={!body || sending}
					className="rounded-full bg-primary-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					Comment
				</button>
			</div>
		</div>
	);
}
