import {
	forwardRef,
	type KeyboardEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useId,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	type CaretOffset,
	caretOffsetToViewportRect,
	getTextareaCaretOffset,
} from "./caretRect";
import ImageUploadPopover from "./ImageUploadPopover";
import type { ViewportRect } from "./popoverPlacement";
import {
	isPickerUnavailable,
	type TaskFieldCatalogState,
	type TaskFieldCommandOption,
	TaskFieldCommandPopover,
} from "./TaskFieldCommandPopover";
import type {
	TaskMetadataAction,
	TaskMetadataDraft,
} from "./taskMetadataDraft";

export const TASK_TITLE_MAX_LENGTH = 255;

export interface TaskFieldCommandDefinition {
	id: string;
	label: string;
	/** Leading glyph for this field's row in the command menu. */
	icon?: ReactNode;
	multiple?: boolean;
	catalogState?: TaskFieldCatalogState;
	options: TaskFieldCommandOption[];
	onRetry?: () => void;
	mapOptionToValue: (optionId: string) => unknown;
	buildSelectAction: (value: unknown) => TaskMetadataAction;
	buildRemoveAction: () => TaskMetadataAction;
	getSelectedOptionIds: (draft: TaskMetadataDraft) => string[];
}

export interface TaskFileCommandDefinition {
	kind: "file";
	id: string;
	label: string;
	/** Leading glyph for this file trigger's row in the command menu. */
	icon?: ReactNode;
	accept: string;
	/** File triggers always open a multi-file picker; this is retained for callers that need to opt out. */
	multiple?: boolean;
	onFilesSelected: (files: File[]) => void;
}

/** A menu row that hands off to the caller (e.g. opens a popover) instead of picking a value. */
export interface TaskActionCommandDefinition {
	kind: "action";
	id: string;
	label: string;
	/** Leading glyph for this action's row in the command menu. */
	icon?: ReactNode;
	onSelect: () => void;
}

type TaskCommandDefinition =
	| TaskFieldCommandDefinition
	| TaskFileCommandDefinition
	| TaskActionCommandDefinition;

function isTaskFileCommand(
	command: TaskCommandDefinition,
): command is TaskFileCommandDefinition {
	return "kind" in command && command.kind === "file";
}

function isTaskActionCommand(
	command: TaskCommandDefinition,
): command is TaskActionCommandDefinition {
	return "kind" in command && command.kind === "action";
}

const EMPTY_FILE_COMMANDS: TaskFileCommandDefinition[] = [];
const EMPTY_ACTION_COMMANDS: TaskActionCommandDefinition[] = [];

export interface TaskSubmitCandidate {
	valid: boolean;
	title: string;
	titleRequired?: boolean;
	titleTooLong?: boolean;
}

export interface TaskTitleEditorHandle {
	getSubmitCandidate: () => TaskSubmitCandidate;
	isCommandOpen: () => boolean;
	peelEscapeLayer: () => boolean;
}

interface TaskTitleEditorProps {
	fields: TaskFieldCommandDefinition[];
	fileCommands?: TaskFileCommandDefinition[];
	/** Listed after the fields and before the file commands. */
	actionCommands?: TaskActionCommandDefinition[];
	draft: TaskMetadataDraft;
	dispatch: (action: TaskMetadataAction) => void;
	placeholder?: string;
	/** Accessible name for the combobox; defaults to placeholder. */
	ariaLabel?: string;
	titleMaxLength?: number;
	fieldErrors?: Partial<Record<string, string>>;
	onTitleChange?: (plainTitle: string) => void;
	suppressPlainEnter?: boolean;
	/** When true, Escape in the value stage peels to the field menu instead of closing. */
	layeredEscape?: boolean;
}

type CommandStage = "field" | "value" | null;

interface CommandState {
	open: boolean;
	stage: CommandStage;
	fieldId: string | null;
	query: string;
	activeIndex: number;
	commandStart: number;
	editingFieldId: string | null;
}

const initialCommandState = (): CommandState => ({
	open: false,
	stage: null,
	fieldId: null,
	query: "",
	activeIndex: 0,
	commandStart: -1,
	editingFieldId: null,
});

function isEmailLikeAt(text: string, atIndex: number): boolean {
	const after = text.slice(atIndex + 1);
	if (!after) return false;
	const before = text[atIndex - 1];
	return Boolean(
		before && /\S/.test(before) && /\S/.test(after.split(/\s/)[0] ?? ""),
	);
}

function findCommandAt(text: string): { start: number; query: string } | null {
	const atIndex = text.lastIndexOf("@");
	if (atIndex < 0 || isEmailLikeAt(text, atIndex)) return null;
	const query = text.slice(atIndex + 1);
	if (/\s/.test(query)) return null;
	return { start: atIndex, query };
}

function isDateFieldId(id: string | null): boolean {
	return id === "dueDate" || id === "startDate" || id === "endDate";
}

function isValidCommandTrigger(text: string, atIndex: number): boolean {
	if (isEmailLikeAt(text, atIndex)) return false;
	if (atIndex === 0) return true;
	const before = text[atIndex - 1];
	if (before === " " || before === "\t") return true;
	return atIndex === text.length - 1;
}

function filterByQuery<T extends { label: string }>(items: T[], query: string) {
	const normalized = query.trim().toLowerCase();
	if (!normalized) return items;
	return items.filter((item) => item.label.toLowerCase().includes(normalized));
}

export const TaskTitleEditor = forwardRef<
	TaskTitleEditorHandle,
	TaskTitleEditorProps
>(function TaskTitleEditor(
	{
		fields,
		fileCommands = EMPTY_FILE_COMMANDS,
		actionCommands = EMPTY_ACTION_COMMANDS,
		draft,
		dispatch,
		placeholder = "Task title",
		ariaLabel,
		titleMaxLength = TASK_TITLE_MAX_LENGTH,
		fieldErrors = {},
		onTitleChange,
		suppressPlainEnter = false,
		layeredEscape = false,
	},
	ref,
) {
	const [title, setTitle] = useState("");
	const [command, setCommand] = useState<CommandState>(initialCommandState);
	const [selectedChipId, setSelectedChipId] = useState<string | null>(null);
	const [announcement, setAnnouncement] = useState("");
	const [isComposing, setIsComposing] = useState(false);
	const [filePickerCommand, setFilePickerCommand] =
		useState<TaskFileCommandDefinition | null>(null);
	const textareaRef = useRef<HTMLTextAreaElement>(null);
	const shellRef = useRef<HTMLDivElement>(null);
	const commandPopoverRef = useRef<HTMLDivElement>(null);
	const restoreCaretRef = useRef<number | null>(null);
	const suppressCommandRef = useRef(false);
	const caretOffsetCacheRef = useRef<{
		key: string;
		offset: CaretOffset;
	} | null>(null);
	const listboxId = useId();

	const availableFields = useMemo(
		() => fields.filter((field) => field.catalogState !== "disabled"),
		[fields],
	);
	const fieldCommands = useMemo<TaskCommandDefinition[]>(
		() => [...availableFields, ...actionCommands, ...fileCommands],
		[availableFields, actionCommands, fileCommands],
	);

	const getField = useCallback(
		(fieldId: string | null) => fields.find((field) => field.id === fieldId),
		[fields],
	);

	const plainTitle = useCallback((fullTitle: string, commandStart: number) => {
		if (commandStart < 0) return fullTitle;
		return fullTitle.slice(0, commandStart).replace(/\s+$/, "");
	}, []);

	const restoreFocus = useCallback((caret: number) => {
		restoreCaretRef.current = caret;
		requestAnimationFrame(() => {
			const textarea = textareaRef.current;
			if (!textarea) return;
			textarea.focus();
			const position = restoreCaretRef.current ?? textarea.value.length;
			textarea.setSelectionRange(position, position);
		});
	}, []);

	const closeFilePicker = useCallback(() => {
		setFilePickerCommand(null);
		restoreFocus(title.length);
	}, [restoreFocus, title.length]);

	const closeCommand = useCallback(
		(caret?: number) => {
			const position =
				caret ??
				(command.commandStart >= 0
					? plainTitle(title, command.commandStart).length
					: title.length);
			setCommand(initialCommandState());
			restoreFocus(position);
		},
		[command.commandStart, plainTitle, restoreFocus, title],
	);

	const peelValueToFieldLayer = useCallback(() => {
		const nextPlain = plainTitle(title, command.commandStart);
		setTitle(`${nextPlain}@`);
		setCommand({
			open: true,
			stage: "field",
			fieldId: null,
			query: "",
			activeIndex: 0,
			commandStart: nextPlain.length,
			editingFieldId: null,
		});
		restoreFocus(nextPlain.length + 1);
	}, [command.commandStart, plainTitle, restoreFocus, title]);

	const announce = useCallback((message: string) => {
		setAnnouncement(message);
	}, []);

	const openCommandAt = useCallback(
		(
			_fullTitle: string,
			start: number,
			query: string,
			stage: CommandStage = "field",
			fieldId: string | null = null,
		) => {
			const filtered =
				stage === "field"
					? filterByQuery(fieldCommands, query)
					: filterByQuery(getField(fieldId)?.options ?? [], query);
			setCommand({
				open: true,
				stage,
				fieldId,
				query,
				activeIndex: 0,
				commandStart: start,
				editingFieldId: null,
			});
			if (filtered.length === 0 && stage === "field") {
				setCommand((current) => ({ ...current, activeIndex: 0 }));
			}
		},
		[fieldCommands, getField],
	);

	const syncCommandFromTitle = useCallback(
		(nextTitle: string) => {
			const match = findCommandAt(nextTitle);
			if (!match) {
				if (command.open && !command.editingFieldId) {
					setCommand(initialCommandState());
				}
				return;
			}
			if (command.editingFieldId) return;
			const filtered = filterByQuery(fieldCommands, match.query);
			setCommand((current) => ({
				open: true,
				stage: current.stage === "value" ? "value" : "field",
				fieldId: current.stage === "value" ? current.fieldId : null,
				query: match.query,
				activeIndex: Math.min(
					current.activeIndex,
					Math.max(filtered.length - 1, 0),
				),
				commandStart: match.start,
				editingFieldId: null,
			}));
		},
		[fieldCommands, command.editingFieldId, command.open],
	);

	useEffect(() => {
		if (!command.open) return;
		const onPointerDown = (event: MouseEvent) => {
			const target = event.target as Node;
			if (shellRef.current?.contains(target)) return;
			if (commandPopoverRef.current?.contains(target)) return;
			closeCommand(
				command.commandStart >= 0
					? plainTitle(title, command.commandStart).length
					: title.length,
			);
		};
		document.addEventListener("mousedown", onPointerDown);
		return () => document.removeEventListener("mousedown", onPointerDown);
	}, [closeCommand, command.commandStart, command.open, plainTitle, title]);

	const activeField = getField(command.fieldId);
	const fieldOptions = filterByQuery(
		fieldCommands,
		command.stage === "field" ? command.query : "",
	);
	const valueOptions =
		command.stage === "value" && activeField
			? filterByQuery(activeField.options, command.query)
			: [];
	const visibleOptions =
		command.stage === "field" ? fieldOptions : valueOptions;
	const activeOption = visibleOptions[command.activeIndex];
	const catalogState =
		command.stage === "field"
			? "ready"
			: (activeField?.catalogState ?? "ready");
	const pickerUnavailable = isPickerUnavailable(
		catalogState,
		command.stage === "value" ? (activeField?.options ?? []) : fieldOptions,
	);

	const activeDescendant =
		activeOption && command.open
			? `${listboxId}-${activeOption.id}`
			: undefined;

	/**
	 * Horizontal anchor follows the `@` caret so the menu reads as originating
	 * from the trigger; vertical anchor stays on the field so the menu opens
	 * below the chip tray instead of covering it.
	 */
	const getCommandAnchorRect = useCallback((): ViewportRect | null => {
		const textarea = textareaRef.current;
		const shell = shellRef.current;
		if (!textarea || !shell) return null;
		const shellRect = shell.getBoundingClientRect();
		const index =
			command.commandStart >= 0 ? command.commandStart : textarea.value.length;
		// Repositioning runs on every scroll event, so only re-measure when the
		// text before the caret (or the wrap width) actually changed.
		const cacheKey = `${textarea.clientWidth}|${textarea.value.slice(0, index)}`;
		let cached = caretOffsetCacheRef.current;
		if (!cached || cached.key !== cacheKey) {
			const offset = getTextareaCaretOffset(textarea, index);
			cached = offset ? { key: cacheKey, offset } : null;
			caretOffsetCacheRef.current = cached;
		}
		if (!cached) return shellRect;
		const caret = caretOffsetToViewportRect(textarea, cached.offset);
		return {
			top: shellRect.top,
			bottom: shellRect.bottom,
			left: caret.left,
			right: caret.right,
		};
	}, [command.commandStart]);

	function focusAdjacentControl(current: HTMLElement, backwards: boolean) {
		const root = shellRef.current?.closest("form") ?? document.body;
		const focusables = Array.from(
			root.querySelectorAll<HTMLElement>(
				'button:not([disabled]):not([tabindex="-1"]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
			),
		);
		const index = focusables.indexOf(current);
		if (index < 0) return;
		const next = focusables[index + (backwards ? -1 : 1)];
		next?.focus();
	}

	const chips = fields.flatMap((field) => {
		const selectedIds = field.getSelectedOptionIds(draft);
		return selectedIds.flatMap((optionId) => {
			const option = field.options.find(
				(candidate) => candidate.id === optionId,
			);
			if (!option) return [];
			const chipId = `${field.id}:${optionId}`;
			return [
				{
					chipId,
					field,
					option,
					label: `${field.label}: ${option.label}`,
				},
			];
		});
	});

	const removeChip = (
		field: TaskFieldCommandDefinition,
		optionLabel: string,
	) => {
		dispatch(field.buildRemoveAction());
		announce(`${field.label} ${optionLabel} removed`);
		setSelectedChipId(null);
	};

	const selectValue = (
		field: TaskFieldCommandDefinition,
		option: TaskFieldCommandOption,
	) => {
		const value = field.mapOptionToValue(option.id);
		// Multi-select actions toggle, so re-picking a chosen option removes it.
		// The live region has to say which one actually happened.
		const removes =
			Boolean(field.multiple) &&
			field.getSelectedOptionIds(draft).includes(option.id);
		dispatch(field.buildSelectAction(value));
		announce(`${field.label} ${option.label} ${removes ? "removed" : "added"}`);
		const nextPlainTitle = plainTitle(title, command.commandStart);
		setTitle(nextPlainTitle);
		if (field.multiple) {
			setCommand((current) => ({
				...current,
				open: true,
				stage: "value",
				fieldId: field.id,
				query: "",
				activeIndex: current.activeIndex,
				commandStart: nextPlainTitle.length,
			}));
			restoreFocus(nextPlainTitle.length);
			return;
		}
		closeCommand(nextPlainTitle.length);
	};

	const enterFieldStage = (field: TaskFieldCommandDefinition) => {
		if (isPickerUnavailable(field.catalogState, field.options)) {
			setCommand((current) => ({
				...current,
				open: true,
				stage: "value",
				fieldId: field.id,
				query: "",
				activeIndex: 0,
			}));
			return;
		}
		const nextPlainTitle = plainTitle(title, command.commandStart);
		const nextTitle = `${nextPlainTitle}@`;
		setTitle(nextTitle);
		setCommand({
			open: true,
			stage: "value",
			fieldId: field.id,
			query: "",
			activeIndex: 0,
			commandStart: nextPlainTitle.length,
			editingFieldId: null,
		});
	};

	const enterFileStage = (fileCommand: TaskFileCommandDefinition) => {
		const nextPlainTitle = plainTitle(title, command.commandStart);
		setTitle(nextPlainTitle);
		setCommand(initialCommandState());
		setFilePickerCommand(fileCommand);
	};

	const runActionCommand = (actionCommand: TaskActionCommandDefinition) => {
		setTitle(plainTitle(title, command.commandStart));
		setCommand(initialCommandState());
		actionCommand.onSelect();
	};

	const enterCommand = (selectedCommand: TaskCommandDefinition) => {
		if (isTaskFileCommand(selectedCommand)) {
			enterFileStage(selectedCommand);
		} else if (isTaskActionCommand(selectedCommand)) {
			runActionCommand(selectedCommand);
		} else {
			enterFieldStage(selectedCommand);
		}
	};

	const handleFilesSelected = (files: File[]) => {
		const selectedCommand = filePickerCommand;
		if (selectedCommand && files.length > 0) {
			selectedCommand.onFilesSelected(files);
		}
		closeFilePicker();
	};

	const openChipEditor = (field: TaskFieldCommandDefinition) => {
		setSelectedChipId(null);
		setCommand({
			open: true,
			stage: "value",
			fieldId: field.id,
			query: "",
			activeIndex: Math.max(
				0,
				filterByQuery(field.options, "").findIndex((option) =>
					field.getSelectedOptionIds(draft).includes(option.id),
				),
			),
			commandStart: title.length,
			editingFieldId: field.id,
		});
	};

	/**
	 * Pointer commit. Unlike Enter, this takes the row the user actually
	 * clicked — no "advance to the next unselected option" shortcut, which only
	 * makes sense for repeated keypresses.
	 */
	const commitOptionAtIndex = (index: number) => {
		if (command.stage === "field") {
			const selectedCommand = fieldOptions[index];
			if (!selectedCommand) return;
			enterCommand(selectedCommand);
			return;
		}
		if (command.stage !== "value" || !activeField || pickerUnavailable) return;
		const option = valueOptions[index];
		if (!option) return;
		selectValue(activeField, option);
	};

	const handleTitleChange = (nextTitle: string) => {
		setTitle(nextTitle);
		onTitleChange?.(plainTitle(nextTitle, command.commandStart));
		setSelectedChipId(null);
		if (suppressCommandRef.current) {
			suppressCommandRef.current = false;
			setCommand(initialCommandState());
			return;
		}
		if (isComposing || command.editingFieldId) return;
		const match = findCommandAt(nextTitle);
		if (!match) {
			if (command.open) setCommand(initialCommandState());
			return;
		}
		syncCommandFromTitle(nextTitle);
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
		if (isComposing || event.nativeEvent.isComposing) return;

		if (event.key === "Tab") {
			if (command.open) {
				const nextPlain = plainTitle(title, command.commandStart);
				setTitle(nextPlain);
				setCommand(initialCommandState());
			}
			setSelectedChipId(null);
			return;
		}

		if (event.key === "@" && !command.open) {
			const textarea = textareaRef.current;
			if (!textarea) return;
			const atIndex = textarea.selectionStart;
			const nextTitle =
				title.slice(0, atIndex) + "@" + title.slice(textarea.selectionEnd);
			if (
				!isEmailLikeAt(nextTitle, atIndex) &&
				isValidCommandTrigger(nextTitle, atIndex)
			) {
				event.preventDefault();
				setTitle(nextTitle);
				openCommandAt(nextTitle, atIndex, "");
			}
			return;
		}

		if (event.key === "Escape") {
			if (command.open) {
				event.preventDefault();
				event.stopPropagation();
				if (layeredEscape && command.stage === "value") {
					peelValueToFieldLayer();
				} else {
					closeCommand(
						command.commandStart >= 0
							? plainTitle(title, command.commandStart).length
							: title.length,
					);
				}
			} else if (selectedChipId) {
				setSelectedChipId(null);
			}
			return;
		}

		if (event.key === "Backspace" && !command.open) {
			const textarea = textareaRef.current;
			if (!textarea) return;
			const atEnd =
				textarea.selectionStart === textarea.selectionEnd &&
				textarea.selectionEnd === title.length;
			if (atEnd && chips.length > 0) {
				const lastChip = chips[chips.length - 1];
				if (selectedChipId === lastChip.chipId) {
					event.preventDefault();
					removeChip(lastChip.field, lastChip.option.label);
					return;
				}
				if (title.length === 0 || textarea.selectionStart === title.length) {
					event.preventDefault();
					setSelectedChipId(lastChip.chipId);
					return;
				}
			}
		}

		if (!command.open) return;

		if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			if (visibleOptions.length === 0) return;
			event.preventDefault();
			const step = event.key === "ArrowDown" ? 1 : -1;
			setCommand((current) => ({
				...current,
				activeIndex:
					(current.activeIndex + step + visibleOptions.length) %
					visibleOptions.length,
			}));
			return;
		}

		if (event.key === "Enter") {
			if (
				suppressPlainEnter &&
				!command.open &&
				!event.metaKey &&
				!event.ctrlKey
			) {
				event.preventDefault();
				return;
			}
			event.preventDefault();
			event.stopPropagation();

			if (command.stage === "field") {
				const selectedCommand =
					fieldOptions[command.activeIndex] ?? fieldOptions[0];
				if (!selectedCommand) return;
				enterCommand(selectedCommand);
				return;
			}

			if (command.stage === "value" && activeField) {
				const typedDate = command.query.trim();
				if (
					isDateFieldId(activeField.id) &&
					/^\d{4}-\d{2}-\d{2}$/.test(typedDate)
				) {
					selectValue(activeField, {
						id: typedDate,
						label: typedDate,
					});
					return;
				}
			}

			if (pickerUnavailable) return;

			if (command.stage === "value" && activeField) {
				if (!activeOption) {
					if (activeField.multiple && command.query === "") {
						closeCommand(plainTitle(title, command.commandStart).length);
					}
					return;
				}
				const selected = activeField.getSelectedOptionIds(draft);
				if (
					activeField.multiple &&
					command.query === "" &&
					selected.includes(activeOption.id)
				) {
					const nextUnselected = valueOptions.find(
						(option) => !selected.includes(option.id),
					);
					if (nextUnselected) {
						selectValue(activeField, nextUnselected);
						return;
					}
					closeCommand(plainTitle(title, command.commandStart).length);
					return;
				}
				selectValue(activeField, activeOption);
				return;
			}
		}
	};

	useImperativeHandle(ref, () => ({
		getSubmitCandidate: () => {
			const currentPlain = plainTitle(title, command.commandStart);
			const trimmed = currentPlain.trim();
			if (trimmed === "") {
				return {
					valid: false,
					title: currentPlain,
					titleRequired: chips.length > 0 || currentPlain.length > 0,
				};
			}
			if (trimmed.length > titleMaxLength) {
				return { valid: false, title: trimmed, titleTooLong: true };
			}
			return { valid: true, title: trimmed };
		},
		isCommandOpen: () => command.open,
		peelEscapeLayer: () => {
			if (!command.open) return false;
			if (command.stage === "value") {
				peelValueToFieldLayer();
				return true;
			}
			closeCommand(
				command.commandStart >= 0
					? plainTitle(title, command.commandStart).length
					: title.length,
			);
			return true;
		},
	}));

	const listLabel =
		command.stage === "field"
			? "Task fields"
			: `${activeField?.label ?? "Value"} options`;
	const selectedIds =
		command.stage === "value" && activeField
			? activeField.getSelectedOptionIds(draft)
			: [];

	return (
		<div ref={shellRef} className="relative flex w-full flex-col gap-1.5">
			<ImageUploadPopover
				open={filePickerCommand !== null}
				anchorRef={shellRef}
				accept={filePickerCommand?.accept}
				multiple={filePickerCommand?.multiple ?? true}
				onFilesSelected={handleFilesSelected}
				onClose={closeFilePicker}
			/>
			<textarea
				ref={textareaRef}
				rows={1}
				value={title}
				placeholder={placeholder}
				aria-label={ariaLabel ?? placeholder}
				role="combobox"
				aria-expanded={command.open}
				aria-controls={command.open ? listboxId : undefined}
				aria-activedescendant={activeDescendant}
				aria-autocomplete="list"
				onChange={(event) => handleTitleChange(event.target.value)}
				onKeyDown={(event) => {
					if (event.key === "Tab" && event.shiftKey) {
						handleKeyDown(event);
						focusAdjacentControl(event.currentTarget, true);
						return;
					}
					handleKeyDown(event);
				}}
				onCompositionStart={() => setIsComposing(true)}
				onCompositionEnd={() => {
					setIsComposing(false);
					suppressCommandRef.current = true;
				}}
				className="min-h-8 w-full resize-none border-0 bg-transparent p-0 text-neutral-900 text-sm focus:outline-none"
			/>
			{chips.length > 0 ? (
				<div className="flex flex-wrap items-center gap-1.5">
					{chips.map(({ chipId, field, option, label }) => {
						const chipError = fieldErrors[field.id];
						const selected = selectedChipId === chipId;
						const tone = chipError
							? "bg-error-100 text-error-900"
							: selected
								? "bg-primary-200 text-primary-900 ring-2 ring-primary-600"
								: "bg-primary-100 text-primary-800";
						return (
							<span
								key={chipId}
								className={`group inline-flex max-w-full animate-chip-in items-center gap-0.5 rounded-full py-0.5 pr-1 pl-2 transition-colors focus-within:ring-2 focus-within:ring-primary-600 focus-within:ring-offset-2 focus-within:ring-offset-white motion-reduce:animate-none ${tone}`}
							>
								<button
									type="button"
									data-selected={selected ? "true" : "false"}
									data-invalid={chipError ? "true" : undefined}
									aria-invalid={chipError ? true : undefined}
									aria-label={chipError ? `${label}. ${chipError}` : label}
									onClick={() => openChipEditor(field)}
									onKeyDown={(event) => {
										if (event.key !== "Tab") return;
										event.preventDefault();
										focusAdjacentControl(event.currentTarget, event.shiftKey);
									}}
									className="flex min-w-0 items-center gap-1 text-xs focus:outline-none"
								>
									{(option.icon ?? field.icon) ? (
										<span className="flex shrink-0 items-center">
											{option.icon ?? field.icon}
										</span>
									) : null}
									{/* The field name lives in the accessible name only — the
									    glyph carries it visually, so the chip stays compact. */}
									<span className="max-w-40 truncate">{option.label}</span>
								</button>
								<button
									type="button"
									aria-label={`Remove ${label}`}
									tabIndex={-1}
									onClick={() => removeChip(field, option.label)}
									className="shrink-0 rounded-full px-1 text-xs leading-none opacity-50 transition hover:bg-black/10 hover:opacity-100 focus:outline-none"
								>
									×
								</button>
							</span>
						);
					})}
				</div>
			) : null}
			{command.open ? (
				<TaskFieldCommandPopover
					stage={command.stage ?? "field"}
					listLabel={listLabel}
					heading={
						command.stage === "value"
							? (activeField?.label ?? "Options")
							: undefined
					}
					options={visibleOptions}
					activeIndex={command.activeIndex}
					selectedIds={selectedIds}
					multiple={activeField?.multiple}
					catalogState={command.stage === "value" ? catalogState : "ready"}
					onRetry={activeField?.onRetry}
					listboxId={listboxId}
					anchorRef={textareaRef}
					getAnchorRect={getCommandAnchorRect}
					popoverRef={commandPopoverRef}
					onSelect={commitOptionAtIndex}
					onHoverIndex={(index) =>
						setCommand((current) => ({ ...current, activeIndex: index }))
					}
				/>
			) : null}
			<div aria-live="polite" className="sr-only">
				{announcement}
			</div>
			{(() => {
				const candidate = (() => {
					const currentPlain = plainTitle(title, command.commandStart);
					if (currentPlain.trim() === "" && chips.length > 0) return true;
					return false;
				})();
				return candidate ? (
					<p className="w-full text-error-500 text-xs">Title is required.</p>
				) : null;
			})()}
		</div>
	);
});
