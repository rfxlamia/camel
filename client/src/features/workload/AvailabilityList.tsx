import { useState } from "react";
import { buttonGhostClass } from "../../shared/atomClasses";
import { formatDueDate } from "../../shared/boardViewUtils";
import { AvailabilityForm } from "./AvailabilityForm";
import { formatHours } from "./capacityHours";
import { workloadApi } from "./workloadApi";
import type { AvailabilityException } from "./workloadTypes";

interface Props {
	workspaceId: number;
	userId: number;
	name: string;
	exceptions: AvailabilityException[];
	/** Members change only their own. */
	own: boolean;
	onChanged: () => Promise<void>;
}

function describe({ startDate, endDate, dailyMinutes }: AvailabilityException) {
	const hours =
		dailyMinutes === 0 ? "Away" : `${formatHours(dailyMinutes)} a day`;
	const from = formatDueDate(startDate);
	return startDate === endDate
		? `${hours}, ${from}`
		: `${hours}, ${from} to ${formatDueDate(endDate)}`;
}

/** A member's availability exceptions, editable on the caller's own row. */
export function AvailabilityList({
	workspaceId,
	userId,
	name,
	exceptions,
	own,
	onChanged,
}: Props) {
	const [failed, setFailed] = useState(false);

	async function remove(id: number) {
		setFailed(false);
		try {
			await workloadApi.removeAvailability(workspaceId, userId, id);
			await onChanged();
		} catch {
			setFailed(true);
		}
	}

	if (!own && exceptions.length === 0) return null;
	return (
		<div className="w-full space-y-2">
			{exceptions.length > 0 && (
				<ul aria-label={`Availability of ${name}`} className="space-y-1">
					{exceptions.map((exception) => (
						<li
							key={exception.id}
							className="flex flex-wrap items-center gap-2 text-sm text-neutral-700"
						>
							<span>{describe(exception)}</span>
							{own && (
								<button
									type="button"
									aria-label={`Remove ${describe(exception)}`}
									onClick={() => void remove(exception.id)}
									className={buttonGhostClass}
								>
									Remove
								</button>
							)}
						</li>
					))}
				</ul>
			)}
			{failed && (
				<p role="alert" className="text-sm text-error-500">
					Couldn't remove it. Try again.
				</p>
			)}
			{own && (
				<AvailabilityForm
					onAdd={async (exception) => {
						await workloadApi.addAvailability(workspaceId, userId, exception);
						await onChanged();
					}}
				/>
			)}
		</div>
	);
}
