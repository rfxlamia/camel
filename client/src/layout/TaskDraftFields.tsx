import { type KeyboardEvent, useLayoutEffect, useRef } from "react";

/** Grows a borderless textarea to fit its content, so no inner scrollbar shows. */
function autoGrow(el: HTMLTextAreaElement | null) {
	if (!el) return;
	el.style.height = "auto";
	el.style.height = `${el.scrollHeight}px`;
}

/** The task's title and description, which wait for Save. */
export function TaskDraftFields({
	title,
	description,
	readOnly,
	onTitleChange,
	onDescriptionChange,
	onSave,
}: {
	title: string;
	description: string;
	readOnly: boolean;
	onTitleChange: (value: string) => void;
	onDescriptionChange: (value: string) => void;
	/** Cmd or Ctrl with Enter. */
	onSave: () => void;
}) {
	const titleRef = useRef<HTMLTextAreaElement>(null);
	const descriptionRef = useRef<HTMLTextAreaElement>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the draft text is the resize trigger, not a value the effect reads
	useLayoutEffect(() => autoGrow(titleRef.current), [title]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: as above, for the description
	useLayoutEffect(() => autoGrow(descriptionRef.current), [description]);

	const onDraftKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
		if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
			e.preventDefault();
			if (!readOnly) onSave();
		}
	};

	return (
		<>
			<label htmlFor="tracker-title" className="sr-only">
				Title
			</label>
			<textarea
				id="tracker-title"
				ref={titleRef}
				value={title}
				readOnly={readOnly}
				rows={1}
				onChange={(e) => onTitleChange(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
						e.preventDefault();
						return;
					}
					onDraftKeyDown(e);
				}}
				placeholder="Item title"
				className="w-full resize-none overflow-hidden border-0 bg-transparent font-semibold text-[1.5625rem] text-neutral-900 leading-[1.25] tracking-tight placeholder:text-neutral-400 focus:outline-none"
			/>

			<label htmlFor="tracker-description" className="sr-only">
				Description
			</label>
			<textarea
				id="tracker-description"
				ref={descriptionRef}
				value={description}
				readOnly={readOnly}
				rows={3}
				onChange={(e) => onDescriptionChange(e.target.value)}
				onKeyDown={onDraftKeyDown}
				placeholder={readOnly ? "No description" : "Add a description…"}
				className="mt-4 min-h-24 w-full resize-none overflow-hidden border-0 bg-transparent text-[0.9375rem] text-neutral-700 leading-relaxed placeholder:text-neutral-400 focus:outline-none"
			/>
		</>
	);
}
