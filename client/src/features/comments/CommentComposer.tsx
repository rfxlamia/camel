import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { ApiError } from "../../shared/apiRequest";
import {
	MAX_ATTACHMENT_COUNT,
	type PreparedImagePair,
	prepareImageAttachment,
} from "../../shared/imageAttachments";
import { CommentImagePicker, type PendingImage } from "./CommentImagePicker";
import { MentionPicker } from "./MentionPicker";
import {
	activeMention,
	insertMention,
	type MentionCandidate,
	matchMembers,
} from "./mentionQuery";

/**
 * Textarea + Comment button. Keeps the text when sending fails so nothing
 * typed is lost; Cmd/Ctrl+Enter sends. Typing `@` lists matching members;
 * arrows move, Enter or Tab inserts `@username `, Escape closes the list.
 * Up to 3 PNG/JPEG images can go with the comment; they stay on a failure.
 */
export function CommentComposer({
	onSubmit,
	onDraftChange,
	members = [],
	initialBody = "",
	autoFocus = false,
}: {
	onSubmit: (body: string, images: PreparedImagePair[]) => Promise<void>;
	/** Told whether something is written that a close would lose; stable. */
	onDraftChange?: (hasDraft: boolean) => void;
	members?: MentionCandidate[];
	/** Starting text, e.g. `@name ` for a reply; the caret goes to its end. */
	initialBody?: string;
	autoFocus?: boolean;
}) {
	const [text, setText] = useState(initialBody);
	const [caret, setCaret] = useState(initialBody.length);
	const [activeIndex, setActiveIndex] = useState(0);
	const [dismissedAt, setDismissedAt] = useState<number | null>(null);
	const [sending, setSending] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [images, setImages] = useState<PendingImage[]>([]);
	const [imageError, setImageError] = useState<string | null>(null);
	const nextKey = useRef(0);
	const boxRef = useRef<HTMLTextAreaElement>(null);
	const pendingCaret = useRef<number | null>(null);
	const listId = useId();
	const inputId = useId();
	const body = text.trim();
	const hasDraft = body !== "" || images.length > 0;
	useEffect(() => {
		if (!hasDraft) return;
		onDraftChange?.(true);
		return () => onDraftChange?.(false);
	}, [hasDraft, onDraftChange]);

	const mention = activeMention(text, caret);
	const options =
		mention && mention.start !== dismissedAt
			? matchMembers(members, mention.query)
			: [];
	const open = options.length > 0;
	const active = open ? Math.min(activeIndex, options.length - 1) : 0;

	useEffect(() => {
		if (pendingCaret.current === null || !boxRef.current) return;
		boxRef.current.setSelectionRange(
			pendingCaret.current,
			pendingCaret.current,
		);
		pendingCaret.current = null;
	});

	async function send() {
		if (!body || sending) return;
		setSending(true);
		setError(null);
		try {
			await onSubmit(
				body,
				images.map((i) => i.pair),
			);
			setText("");
			setCaret(0);
			setImages([]);
		} catch (err) {
			setError(
				err instanceof ApiError && err.status === 409
					? err.message
					: "Couldn't post your comment. Try again.",
			);
		} finally {
			setSending(false);
		}
	}

	async function addFiles(files: File[]) {
		setImageError(null);
		const room = MAX_ATTACHMENT_COUNT - images.length;
		if (files.length > room) {
			setImageError(`A comment can have up to ${MAX_ATTACHMENT_COUNT} images.`);
		}
		const added: PendingImage[] = [];
		for (const file of files.slice(0, Math.max(room, 0))) {
			const result = await prepareImageAttachment(file);
			if (result.kind === "invalid") {
				setImageError(`${file.name}: ${result.error}`);
				continue;
			}
			nextKey.current += 1;
			added.push({
				key: String(nextKey.current),
				name: file.name,
				pair: result.prepared,
			});
		}
		setImages((prev) => [...prev, ...added].slice(0, MAX_ATTACHMENT_COUNT));
	}

	function choose(member: MentionCandidate) {
		if (!mention) return;
		const next = insertMention(text, mention, member.username);
		setText(next.text);
		setCaret(next.caret);
		setActiveIndex(0);
		pendingCaret.current = next.caret;
	}

	function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
		if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
			e.preventDefault();
			void send();
			return;
		}
		if (!open || e.nativeEvent.isComposing) return;
		if (e.key === "ArrowDown" || e.key === "ArrowUp") {
			e.preventDefault();
			const step = e.key === "ArrowDown" ? 1 : -1;
			setActiveIndex((active + step + options.length) % options.length);
		} else if (e.key === "Enter" || e.key === "Tab") {
			e.preventDefault();
			choose(options[active]);
		} else if (e.key === "Escape") {
			// Keep the card panel's Escape-to-close from firing too.
			e.preventDefault();
			e.stopPropagation();
			e.nativeEvent.stopImmediatePropagation();
			setDismissedAt(mention?.start ?? null);
		}
	}

	const syncCaret = () => setCaret(boxRef.current?.selectionStart ?? 0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: focus once on mount only
	useEffect(() => {
		if (!autoFocus || !boxRef.current) return;
		const box = boxRef.current;
		box.focus();
		box.setSelectionRange(box.value.length, box.value.length);
	}, []);

	return (
		<div className="mt-3">
			<label
				htmlFor={inputId}
				className="mb-1.5 block text-sm font-medium text-neutral-700"
			>
				Write a comment
			</label>
			<textarea
				ref={boxRef}
				id={inputId}
				aria-autocomplete="list"
				// While the list is open its Escape is ours: a surrounding popover
				// (useAnchoredPopover) leaves it alone instead of closing.
				data-owns-escape={open ? "" : undefined}
				aria-controls={open ? listId : undefined}
				aria-activedescendant={
					open ? `${listId}-${options[active].userId}` : undefined
				}
				value={text}
				readOnly={sending}
				rows={2}
				onChange={(e) => {
					setText(e.target.value);
					setCaret(e.target.selectionStart ?? e.target.value.length);
					setActiveIndex(0);
					setDismissedAt(null);
				}}
				onKeyDown={onKeyDown}
				onKeyUp={syncCaret}
				onClick={syncCaret}
				className="w-full resize-y rounded-md border border-neutral-200 px-3 py-2 text-sm text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
			/>
			{open && (
				<MentionPicker
					id={listId}
					options={options}
					activeIndex={active}
					onChoose={choose}
				/>
			)}
			{error && (
				<p role="alert" className="mt-1 text-sm text-error-500">
					{error}
				</p>
			)}
			<div className="mt-2 flex items-start justify-between gap-2">
				<CommentImagePicker
					images={images}
					error={imageError}
					disabled={sending || images.length >= MAX_ATTACHMENT_COUNT}
					locked={sending}
					onAdd={(files) => void addFiles(files)}
					onRemove={(key) =>
						setImages((prev) => prev.filter((i) => i.key !== key))
					}
				/>
				<button
					type="button"
					onClick={() => void send()}
					disabled={!body || sending}
					className="shrink-0 rounded-full bg-primary-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					Comment
				</button>
			</div>
		</div>
	);
}
