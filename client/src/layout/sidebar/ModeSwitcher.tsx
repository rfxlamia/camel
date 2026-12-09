import type { Mode } from "./shared";

interface ModeSwitcherProps {
	mode: Mode;
	onSwitch: (m: Mode) => void;
}

const MODES: { value: Mode; label: string }[] = [
	{ value: "kanban", label: "Kanban" },
	{ value: "agent", label: "Agent" },
];

export function ModeSwitcher({ mode, onSwitch }: ModeSwitcherProps) {
	return (
		<div className="relative flex gap-1 rounded-lg bg-neutral-900/5 p-1">
			{/* One white fill slides between the two halves (p-1 + gap-1 → each half is 50% − 6px). */}
			<span
				aria-hidden
				data-testid="mode-indicator"
				className="absolute inset-y-1 left-1 w-[calc(50%-0.375rem)] rounded-md bg-white shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
				style={{
					transform:
						mode === "agent"
							? "translateX(calc(100% + 0.25rem))"
							: "translateX(0)",
				}}
			/>
			{MODES.map(({ value, label }) => (
				<button
					key={value}
					type="button"
					aria-pressed={mode === value}
					onClick={() => onSwitch(value)}
					className={`relative flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${
						mode === value
							? "text-neutral-900"
							: "text-neutral-600 hover:text-neutral-900"
					}`}
				>
					{label}
				</button>
			))}
		</div>
	);
}
