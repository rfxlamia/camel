import { useCallback, useMemo, useState } from "react";
import { CREATE_CHECKLIST_MAX_ITEMS } from "./addCardDetailLimits";

export type AddCardDetailPopover = "description" | "checklist" | null;

/** Card details filled from the `@` menu that live outside the metadata draft. */
export interface AddCardDetails {
	description: string;
	checklist: string[];
}

export function useAddCardDetails() {
	const [description, setDescription] = useState("");
	const [checklist, setChecklist] = useState<string[]>([]);
	const [openPopover, setOpenPopover] = useState<AddCardDetailPopover>(null);

	const details = useMemo<AddCardDetails>(
		() => ({ description, checklist }),
		[description, checklist],
	);

	const addChecklistItem = useCallback((title: string) => {
		const trimmed = title.trim();
		if (!trimmed) return;
		setChecklist((current) =>
			current.length >= CREATE_CHECKLIST_MAX_ITEMS
				? current
				: [...current, trimmed],
		);
	}, []);

	const removeChecklistItem = useCallback((index: number) => {
		setChecklist((current) => current.filter((_, i) => i !== index));
	}, []);

	const clearChecklist = useCallback(() => setChecklist([]), []);

	const resetDetails = useCallback(() => {
		setDescription("");
		setChecklist([]);
		setOpenPopover(null);
	}, []);

	return {
		details,
		openPopover,
		setOpenPopover,
		setDescription,
		addChecklistItem,
		removeChecklistItem,
		clearChecklist,
		resetDetails,
	};
}
