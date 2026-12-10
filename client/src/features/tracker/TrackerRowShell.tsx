import type { ReactNode } from "react";
import { useNavigate } from "react-router";

interface Props {
	itemKey: string;
	itemTitle: string;
	description?: string;
	children: ReactNode;
}

/** The row opens the item independently from its inline edit controls. */
export default function TrackerRowShell({
	itemKey,
	itemTitle,
	description,
	children,
}: Props) {
	const navigate = useNavigate();

	return (
		<div className="group/row relative flex min-h-12 items-center rounded-md bg-white shadow-sm transition-colors hover:bg-primary-100 active:bg-neutral-100 motion-reduce:transition-none">
			<button
				type="button"
				data-testid={`tracker-row-${itemKey}`}
				aria-label={`${itemKey} ${itemTitle}`}
				aria-description={description}
				onClick={() => navigate(`/tracker/${itemKey}`)}
				className="absolute inset-0 cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary-600"
			/>
			<div className="pointer-events-none relative flex min-w-0 flex-1 items-center gap-2.5 px-4 py-1.5 text-left text-sm md:px-6">
				{children}
			</div>
		</div>
	);
}
