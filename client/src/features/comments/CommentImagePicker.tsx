import { ImagePlus, X } from "lucide-react";
import { useRef } from "react";
import type { PreparedImagePair } from "../../shared/imageAttachments";

export interface PendingImage {
	key: string;
	name: string;
	pair: PreparedImagePair;
}

/** "Add image" button with the chosen images as removable chips. */
export function CommentImagePicker({
	images,
	error,
	disabled,
	locked = false,
	onAdd,
	onRemove,
}: {
	images: PendingImage[];
	error: string | null;
	disabled: boolean;
	/** True while the comment is sending: the chips can't be removed. */
	locked?: boolean;
	onAdd: (files: File[]) => void;
	onRemove: (key: string) => void;
}) {
	const inputRef = useRef<HTMLInputElement>(null);
	return (
		<div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
			<input
				ref={inputRef}
				type="file"
				accept="image/png,image/jpeg"
				multiple
				aria-label="Attach image"
				className="hidden"
				onChange={(e) => {
					onAdd(Array.from(e.target.files ?? []));
					e.target.value = "";
				}}
			/>
			<button
				type="button"
				disabled={disabled}
				onClick={() => inputRef.current?.click()}
				className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-neutral-600 text-sm hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50"
			>
				<ImagePlus size={14} aria-hidden />
				Add image
			</button>
			{images.map((img) => (
				<span
					key={img.key}
					className="inline-flex max-w-40 items-center gap-1 rounded-full bg-neutral-100 py-0.5 pr-1 pl-2 text-neutral-700 text-xs"
				>
					<span className="truncate">{img.name}</span>
					<button
						type="button"
						aria-label={`Remove ${img.name}`}
						disabled={locked}
						onClick={() => onRemove(img.key)}
						className="rounded-full p-0.5 hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-50"
					>
						<X size={12} aria-hidden />
					</button>
				</span>
			))}
			{error && (
				<p role="alert" className="w-full text-error-500 text-sm">
					{error}
				</p>
			)}
		</div>
	);
}
