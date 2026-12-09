import { useCallback, useMemo, useState } from "react";

export type AddCardDetailPopover = "description" | null;

/** Card details filled from the `@` menu that live outside the metadata draft. */
export interface AddCardDetails {
	description: string;
}

export function useAddCardDetails() {
	const [description, setDescription] = useState("");
	const [openPopover, setOpenPopover] = useState<AddCardDetailPopover>(null);

	const details = useMemo<AddCardDetails>(
		() => ({ description }),
		[description],
	);

	const resetDetails = useCallback(() => {
		setDescription("");
		setOpenPopover(null);
	}, []);

	return {
		details,
		openPopover,
		setOpenPopover,
		setDescription,
		resetDetails,
	};
}
