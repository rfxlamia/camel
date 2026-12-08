import { Ban, ChevronLeft, ChevronRight } from "lucide-react";
import type { AvatarConfig, AvatarPartCounts, AvatarPartKey } from "../auth";
import { AVATAR_OPTIONAL_PARTS, AVATAR_PART_LABELS } from "./avatarEditor";

const stepButtonClass =
	"flex h-7 w-7 items-center justify-center rounded-full text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600";

/** Order the editor lists the parts in: head to toe. */
const PART_ORDER: AvatarPartKey[] = [
	"face",
	"hair",
	"eyes",
	"mouth",
	"facialHair",
	"accessory",
	"outfit",
];

// Index matches the server's background list; full class strings for Tailwind.
const BACKGROUNDS = [
	{ label: "No background", className: "bg-white" },
	{ label: "Lavender", className: "bg-cat-lavender-200" },
	{ label: "Sky", className: "bg-cat-sky-200" },
	{ label: "Butter", className: "bg-cat-butter-200" },
	{ label: "Mint", className: "bg-cat-mint-200" },
	{ label: "Peach", className: "bg-cat-peach-200" },
	{ label: "Rose", className: "bg-cat-rose-200" },
] as const;

export function AvatarPartSteppers({
	config,
	counts,
	onStep,
}: {
	config: AvatarConfig;
	counts: AvatarPartCounts;
	onStep: (key: AvatarPartKey, delta: 1 | -1) => void;
}) {
	return (
		<ul className="space-y-1">
			{PART_ORDER.map((key) => {
				const label = AVATAR_PART_LABELS[key];
				const isNone = AVATAR_OPTIONAL_PARTS.has(key) && config[key] === 1;
				return (
					<li key={key} className="flex items-center justify-between gap-2">
						<span className="text-sm text-neutral-800">{label}</span>
						<div className="flex items-center gap-1">
							<button
								type="button"
								className={stepButtonClass}
								aria-label={`Previous ${label.toLowerCase()}`}
								onClick={() => onStep(key, -1)}
							>
								<ChevronLeft size={16} aria-hidden />
							</button>
							<span
								className="w-14 text-center text-xs text-neutral-600 tabular-nums"
								aria-live="polite"
							>
								{isNone ? "None" : `${config[key]} / ${counts[key]}`}
							</span>
							<button
								type="button"
								className={stepButtonClass}
								aria-label={`Next ${label.toLowerCase()}`}
								onClick={() => onStep(key, 1)}
							>
								<ChevronRight size={16} aria-hidden />
							</button>
						</div>
					</li>
				);
			})}
		</ul>
	);
}

export function AvatarBackgroundPicker({
	value,
	count,
	onChange,
}: {
	value: number;
	count: number;
	onChange: (bg: number) => void;
}) {
	return (
		<fieldset>
			<legend className="mb-2 text-sm text-neutral-800">Background</legend>
			<div className="flex flex-wrap gap-2">
				{BACKGROUNDS.slice(0, count).map((bg, index) => (
					<button
						key={bg.label}
						type="button"
						aria-label={bg.label}
						aria-pressed={value === index}
						title={bg.label}
						onClick={() => onChange(index)}
						className={`flex h-8 w-8 items-center justify-center rounded-full border ${bg.className} ${
							value === index
								? "border-ink ring-2 ring-primary-600 ring-offset-2"
								: "border-neutral-200"
						} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600`}
					>
						{index === 0 && (
							<Ban size={14} className="text-neutral-400" aria-hidden />
						)}
					</button>
				))}
			</div>
		</fieldset>
	);
}
