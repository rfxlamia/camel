import { Check } from "lucide-react";
import type { KeyboardEvent, RefObject } from "react";
import { tagClass } from "./atomClasses";
import type { PickerOption } from "./pickerOption";
import { Input } from "./ui";

interface Props {
	query: string;
	onQueryChange: (query: string) => void;
	onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
	searchLabel: string;
	listLabel: string;
	listboxId: string;
	options: PickerOption[];
	multiple: boolean;
	/** Shows each option's 1-9 shortcut. */
	numberKeys?: boolean;
	active: number;
	onActiveChange: (index: number) => void;
	onChoose: (id: string) => void;
	/** Lets a host focus the search itself when `autoFocus` can't (hidden panel). */
	inputRef?: RefObject<HTMLInputElement | null>;
}

export function TrackerPropertyPickerPanel({
	query,
	onQueryChange,
	onKeyDown,
	searchLabel,
	listLabel,
	listboxId,
	options,
	multiple,
	numberKeys = true,
	active,
	onActiveChange,
	onChoose,
	inputRef,
}: Props) {
	const activeOption = options[active];
	return (
		<>
			<label className="block shrink-0 px-3 pt-2 pb-1">
				<span className="mb-1 block font-medium text-label text-xs">
					{searchLabel.replace(/…$/, "")}
				</span>
				<Input
					ref={inputRef}
					variant="compact"
					autoFocus
					type="text"
					value={query}
					role="combobox"
					aria-label={searchLabel}
					aria-expanded
					aria-controls={listboxId}
					aria-autocomplete="list"
					aria-activedescendant={
						activeOption ? `${listboxId}-${activeOption.id}` : undefined
					}
					placeholder={searchLabel}
					onChange={(event) => onQueryChange(event.target.value)}
					onKeyDown={onKeyDown}
					className="w-full"
				/>
			</label>
			<ul
				id={listboxId}
				role="listbox"
				aria-label={listLabel}
				aria-multiselectable={multiple || undefined}
				className="max-h-64 min-h-0 flex-1 overflow-y-auto overscroll-contain p-1"
			>
				{options.length === 0 ? (
					<li className="px-2 py-2 text-neutral-600 text-sm">No matches</li>
				) : (
					options.map((option, i) => (
						<li key={option.id} role="presentation">
							<button
								type="button"
								id={`${listboxId}-${option.id}`}
								role="option"
								aria-selected={option.selected}
								onMouseEnter={() => onActiveChange(i)}
								onClick={() => onChoose(option.id)}
								className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-neutral-900 text-sm any-pointer-coarse:min-h-11 ${
									i === active ? "bg-neutral-100" : ""
								}`}
							>
								{option.icon}
								<span className="min-w-0 flex-1">
									<span className="block truncate">{option.label}</span>
									{option.warning && (
										<span
											className={`${tagClass} whitespace-nowrap bg-warning-100 text-warning-900`}
										>
											{option.warning}
										</span>
									)}
								</span>
								{option.hint && (
									<span className="shrink-0 text-neutral-600 text-xs">
										{option.hint}
									</span>
								)}
								{option.selected && (
									<Check
										size={14}
										className="shrink-0 text-primary-600"
										aria-hidden
									/>
								)}
								{numberKeys && i < 9 && (
									<span
										aria-hidden
										className="w-3 shrink-0 text-right text-neutral-600 text-xs tabular-nums"
									>
										{i + 1}
									</span>
								)}
							</button>
						</li>
					))
				)}
			</ul>
		</>
	);
}
