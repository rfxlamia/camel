import type { ReactNode } from "react";

export interface PickerOption {
	id: string;
	label: string;
	hint?: string;
	/** A caution to read before choosing; the option stays choosable. */
	warning?: string;
	icon?: ReactNode;
	selected: boolean;
}
