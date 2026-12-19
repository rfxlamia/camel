import { ChevronDown } from "lucide-react";
import type {
	ComponentPropsWithRef,
	ReactNode,
	SelectHTMLAttributes,
} from "react";

/**
 * Shared field controls (#362). Features pass values, options, callbacks and
 * layout (width, margin); shape, size, colour and states live here and in the
 * theme tokens (`rounded-field`, `rounded-toolbar`, `border-field`, ...).
 */
export type FieldVariant = "default" | "compact" | "toolbar";

const FIELD_BASE =
	"border border-field bg-surface text-content placeholder:text-muted transition-[border-color,box-shadow] focus:outline-none enabled:not-aria-invalid:not-aria-disabled:hover:border-field-hover not-aria-invalid:focus:border-focus not-aria-invalid:focus:shadow-focus disabled:cursor-not-allowed disabled:border-line disabled:bg-subtle disabled:text-disabled aria-disabled:cursor-not-allowed aria-disabled:bg-subtle aria-disabled:text-disabled aria-invalid:border-error-500 aria-invalid:focus:shadow-invalid motion-reduce:transition-none";

/**
 * Field text is 14px; on coarse pointers it uses the base size (16px, 17px in
 * Apple) so iOS Safari does not zoom in when a field gets focus.
 */
const FIELD_SIZE: Record<FieldVariant, string> = {
	default: "rounded-field px-3 py-2 text-sm any-pointer-coarse:text-base",
	compact: "rounded-field px-2.5 text-sm any-pointer-coarse:text-base",
	toolbar: "rounded-toolbar px-3.5 text-sm any-pointer-coarse:text-base",
};

/** One height per single-line variant, so input and select always match. */
const FIELD_HEIGHT: Record<FieldVariant, string> = {
	default: "h-10",
	compact: "h-9",
	toolbar: "h-9 any-pointer-coarse:h-11",
};

/** Class string for a field of the given size. Prefer the components below. */
export function fieldClass(variant: FieldVariant = "default"): string {
	return `${FIELD_BASE} ${FIELD_SIZE[variant]} ${FIELD_HEIGHT[variant]}`;
}

/**
 * The field look on a wrapper, for a token or combobox input whose own
 * <input> stays borderless inside it (e.g. the assignee picker). Focus shows
 * while anything inside the wrapper has focus.
 */
export function fieldShellClass(): string {
	return "rounded-field border border-field bg-surface text-content min-h-10 px-2 py-1.5 transition-[border-color,box-shadow] hover:border-field-hover focus-within:border-focus focus-within:shadow-focus motion-reduce:transition-none any-pointer-coarse:[&_input]:text-base";
}

function join(...parts: Array<string | false | undefined>): string {
	return parts.filter(Boolean).join(" ");
}

export type InputProps = Omit<ComponentPropsWithRef<"input">, "size"> & {
	variant?: FieldVariant;
	/** Decorative icon shown inside the field's start edge. */
	leadingIcon?: ReactNode;
	/** A control inside the field's end edge, e.g. a show-password button. */
	trailing?: ReactNode;
};

export function Input({
	variant = "default",
	leadingIcon,
	trailing,
	className,
	...props
}: InputProps) {
	const wrapped = Boolean(leadingIcon || trailing);
	const input = (
		<input
			{...props}
			className={join(
				fieldClass(variant),
				wrapped && "w-full",
				leadingIcon ? "pl-9" : undefined,
				trailing ? "pr-11" : undefined,
				wrapped ? undefined : className,
			)}
		/>
	);
	if (!wrapped) return input;
	return (
		<span className={join("relative block", className)}>
			{leadingIcon ? (
				<span
					aria-hidden="true"
					className="pointer-events-none absolute top-1/2 left-3 flex -translate-y-1/2 text-muted"
				>
					{leadingIcon}
				</span>
			) : null}
			{input}
			{trailing ? (
				<span className="absolute inset-y-0 right-0 flex items-center">
					{trailing}
				</span>
			) : null}
		</span>
	);
}

export type TextareaProps = ComponentPropsWithRef<"textarea"> & {
	variant?: Exclude<FieldVariant, "toolbar">;
};

/**
 * The Textarea look without its resize rule, for a textarea a library renders
 * (e.g. the chat composer, which grows with its text and sets its own bounds).
 */
export function textareaClass(
	variant: Exclude<FieldVariant, "toolbar"> = "default",
): string {
	return join(
		FIELD_BASE,
		FIELD_SIZE[variant],
		variant === "compact" && "py-1.5",
	);
}

export function Textarea({
	variant = "default",
	className,
	...props
}: TextareaProps) {
	return (
		<textarea
			{...props}
			className={join(textareaClass(variant), "resize-y", className)}
		/>
	);
}

export type SelectProps = Omit<
	ComponentPropsWithRef<"select">,
	"size" | "multiple"
> & {
	variant?: FieldVariant;
	children: SelectHTMLAttributes<HTMLSelectElement>["children"];
};

/** Native select with the shared chevron. `className` sizes the wrapper. */
export function Select({
	variant = "default",
	className,
	children,
	...props
}: SelectProps) {
	return (
		<span className={join("relative inline-block", className)}>
			<select
				{...props}
				className={join(
					fieldClass(variant),
					"w-full appearance-none",
					variant === "compact" ? "pr-8" : "pr-9",
				)}
			>
				{children}
			</select>
			<ChevronDown
				data-slot="select-chevron"
				aria-hidden="true"
				size={16}
				className={join(
					"pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted",
					variant === "compact" ? "right-2.5" : "right-3",
				)}
			/>
		</span>
	);
}

export interface FieldControlProps {
	id: string;
	"aria-invalid"?: true;
	"aria-describedby"?: string;
}

/**
 * Label, hint and error around one control. The render prop receives the id
 * and ARIA wiring; spread it onto the control. Pass any other description ids
 * through `describedBy` so they are merged with the hint and error.
 */
export function FormField({
	id,
	label,
	labelHidden = false,
	hint,
	error,
	describedBy,
	className,
	children,
}: {
	id: string;
	label: ReactNode;
	labelHidden?: boolean;
	hint?: ReactNode;
	error?: ReactNode;
	describedBy?: string;
	className?: string;
	children: (field: FieldControlProps) => ReactNode;
}) {
	const hintId = hint ? `${id}-hint` : undefined;
	const errorId = error ? `${id}-error` : undefined;
	const ariaDescribedBy = join(describedBy, hintId, errorId) || undefined;
	return (
		<div className={join("flex flex-col gap-1", className)}>
			<label
				htmlFor={id}
				className={labelHidden ? "sr-only" : "text-sm font-semibold text-label"}
			>
				{label}
			</label>
			{children({
				id,
				"aria-invalid": error ? true : undefined,
				"aria-describedby": ariaDescribedBy,
			})}
			{hint && (
				<p id={hintId} className="text-sm text-muted">
					{hint}
				</p>
			)}
			{error && (
				<p id={errorId} className="text-sm text-error-500">
					{error}
				</p>
			)}
		</div>
	);
}
