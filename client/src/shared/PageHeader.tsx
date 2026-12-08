import type { ReactNode } from "react";

interface Props {
	subtitle?: string;
	/** Right-aligned actions (buttons, pills). */
	actions?: ReactNode;
}

/**
 * Page intro row under the shared app header: a subtitle on the left and
 * optional actions on the right. The page icon and title live in AppHeader,
 * so pages no longer repeat them here.
 */
export default function PageHeader({ subtitle, actions }: Props) {
	if (!subtitle && !actions) return null;
	return (
		<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
			{subtitle ? (
				<p className="text-sm text-neutral-600">{subtitle}</p>
			) : (
				<span />
			)}
			{actions && (
				<div className="flex shrink-0 items-center gap-2">{actions}</div>
			)}
		</div>
	);
}
