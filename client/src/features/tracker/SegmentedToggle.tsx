/** A small either-or switch for a chart's period or unit. */
export function SegmentedToggle<T extends string | number>({
	label,
	options,
	value,
	onChange,
}: {
	label: string;
	options: { value: T; text: string }[];
	value: T;
	onChange: (value: T) => void;
}) {
	return (
		<div
			role="group"
			aria-label={label}
			className="flex rounded-md bg-subtle p-1"
		>
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					aria-pressed={value === option.value}
					onClick={() => onChange(option.value)}
					className="cursor-pointer rounded-sm px-3 py-1 text-sm font-medium text-label hover:text-strong aria-pressed:bg-surface aria-pressed:text-primary-700 motion-safe:active:scale-[.97]"
				>
					{option.text}
				</button>
			))}
		</div>
	);
}
