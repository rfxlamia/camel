import { Folder } from "lucide-react";
import { useId, useRef, useState } from "react";
import { ProjectIcon } from "../../shared/ProjectIcon";
import { fieldClass } from "../../shared/ui";
import { LazyProjectIconPicker } from "./LazyProjectIconPicker";
import { iconLabel } from "./projectIconSearch";

export interface ProjectIconFieldProps {
	value: string | null;
	onChange: (next: string | null) => void;
}

/** "Icon (optional)" trigger with an inline, searchable icon picker. */
export default function ProjectIconField({
	value,
	onChange,
}: ProjectIconFieldProps) {
	const [open, setOpen] = useState(false);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const id = useId();
	const labelId = `${id}-label`;
	const valueId = `${id}-value`;
	const panelId = `${id}-panel`;

	const close = () => {
		setOpen(false);
		triggerRef.current?.focus();
	};

	return (
		<div>
			<span
				id={labelId}
				className="mb-1.5 block font-medium text-neutral-700 text-sm"
			>
				Icon (optional)
			</span>
			<button
				ref={triggerRef}
				type="button"
				aria-labelledby={`${labelId} ${valueId}`}
				aria-expanded={open}
				aria-controls={open ? panelId : undefined}
				onClick={() => setOpen((current) => !current)}
				className={`flex w-full items-center gap-2 text-left ${fieldClass("compact")}`}
			>
				<ProjectIcon
					name={value}
					size={16}
					className="text-neutral-700"
					fallback={
						<Folder size={16} aria-hidden className="text-neutral-500" />
					}
				/>
				<span id={valueId} className="truncate text-neutral-700">
					{value ? iconLabel(value) : "No icon"}
				</span>
			</button>
			{open && (
				<LazyProjectIconPicker
					id={panelId}
					value={value}
					onSelect={(name) => {
						onChange(name);
						close();
					}}
					onRemove={() => {
						onChange(null);
						close();
					}}
					onClose={close}
				/>
			)}
		</div>
	);
}
