import { useCallback, useMemo, useState } from "react";
import { CREATE_CHECKLIST_MAX_ITEMS } from "./addCardDetailLimits";

export type AddCardDetailPopover = "description" | "checklist" | null;

/** Card details filled from the `@` menu that live outside the metadata draft. */
export interface AddCardDetails {
	description: string;
	checklist: string[];
}

function appendChecklistItem(items: string[], title: string): string[] {
	const trimmed = title.trim();
	if (!trimmed || items.length >= CREATE_CHECKLIST_MAX_ITEMS) return items;
	return [...items, trimmed];
}

export function useAddCardDetails() {
	const [description, setDescription] = useState("");
	const [checklist, setChecklist] = useState<string[]>([]);
	const [checklistDraft, setChecklistDraft] = useState("");
	const [openPopover, setOpenPopover] = useState<AddCardDetailPopover>(null);

	const details = useMemo<AddCardDetails>(
		() => ({
			description,
			checklist: appendChecklistItem(checklist, checklistDraft),
		}),
		[description, checklist, checklistDraft],
	);

	const addChecklistItem = useCallback((title: string) => {
		setChecklist((current) => appendChecklistItem(current, title));
	}, []);

	const removeChecklistItem = useCallback((index: number) => {
		setChecklist((current) => current.filter((_, i) => i !== index));
	}, []);

	const clearChecklist = useCallback(() => {
		setChecklist([]);
		setChecklistDraft("");
	}, []);

	const resetDetails = useCallback(() => {
		setDescription("");
		clearChecklist();
		setOpenPopover(null);
	}, [clearChecklist]);

	return {
		details,
		checklistItems: checklist,
		checklistDraft,
		setChecklistDraft,
		openPopover,
		setOpenPopover,
		setDescription,
		addChecklistItem,
		removeChecklistItem,
		clearChecklist,
		resetDetails,
	};
}
