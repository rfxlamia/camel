import { useId, useRef, useState } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { UserAvatar } from "../../shared/UserAvatar";
import { FormField, Select } from "../../shared/ui";
import type { WorkspaceMember } from "../../types";
import type { TrackerAuxiliaryLoadState } from "./trackerAuxiliaryState";
import type { ProjectManager } from "./trackerTypes";

interface Props {
	managers: ProjectManager[];
	canAppoint: boolean;
	members?: WorkspaceMember[];
	membersLoadState?: TrackerAuxiliaryLoadState;
	saving: boolean;
	/** Resolves true once the change is saved and the project reloaded. */
	onSetManager: (userId: number, wanted: boolean) => Promise<boolean>;
	onDone: (message: string) => void;
}

/** Two people can share a display name, so the username is added when there is one. */
const fullName = (person: Pick<ProjectManager, "displayName" | "username">) =>
	person.username
		? `${person.displayName} (@${person.username})`
		: person.displayName;

/** Who manages the project; Owners and Admins can add and remove people. */
export function TrackerProjectManagersSection({
	managers,
	canAppoint,
	members = [],
	membersLoadState = "loading",
	saving,
	onSetManager,
	onDone,
}: Props) {
	const selectId = useId();
	const selectRef = useRef<HTMLSelectElement>(null);
	const [pickedId, setPickedId] = useState<number | null>(null);
	const candidates = members.filter(
		(member) => !managers.some((manager) => manager.userId === member.userId),
	);
	// A live update can take the picked person off the list.
	const picked = candidates.find((member) => member.userId === pickedId);

	const add = async () => {
		if (!picked || !(await onSetManager(picked.userId, true))) return;
		setPickedId(null);
		onDone(`${fullName(picked)} is now a manager.`);
		selectRef.current?.focus();
	};

	const remove = async (manager: ProjectManager) => {
		if (!(await onSetManager(manager.userId, false))) return;
		onDone(`${fullName(manager)} is no longer a manager.`);
	};

	return (
		<section className="mt-4 border-line border-t pt-3">
			<h3 className="font-semibold text-sm">Project Managers</h3>
			<p className="mt-1 text-muted text-sm">
				Managers can rename this project and change its icon, planning settings,
				phases and milestones.
			</p>
			{managers.length === 0 ? (
				<p className="mt-2 text-sm">No managers yet.</p>
			) : (
				<ul className="mt-2 divide-y divide-line">
					{managers.map((manager) => (
						<li
							key={manager.userId}
							className="flex min-h-11 items-center gap-3 py-2"
						>
							<UserAvatar
								userId={manager.userId}
								name={manager.displayName}
								size={28}
							/>
							<div className="min-w-0 flex-1">
								<p className="truncate font-medium text-sm">
									{manager.displayName}
								</p>
								{manager.username && (
									<p className="truncate text-muted text-xs">
										@{manager.username}
									</p>
								)}
							</div>
							{canAppoint && (
								<button
									type="button"
									aria-label={`Remove ${fullName(manager)}`}
									aria-disabled={saving}
									onClick={() => void remove(manager)}
									className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
								>
									Remove
								</button>
							)}
						</li>
					))}
				</ul>
			)}
			{canAppoint && membersLoadState === "loading" && (
				<p className="mt-3 text-muted text-sm">Loading workspace members…</p>
			)}
			{canAppoint && membersLoadState === "failed" && (
				<p className="mt-3 text-muted text-sm">
					Couldn't load workspace members. Reload the page to add someone.
				</p>
			)}
			{canAppoint && membersLoadState === "ready" && candidates.length > 0 && (
				<div className="mt-3 flex items-end gap-2">
					<FormField
						id={selectId}
						label="Add a manager"
						className="min-w-0 flex-1"
					>
						{(field) => (
							<Select
								{...field}
								ref={selectRef}
								value={picked?.userId ?? ""}
								onChange={(event) =>
									setPickedId(Number(event.target.value) || null)
								}
								className="w-full any-pointer-coarse:min-h-11"
							>
								<option value="">Choose a person</option>
								{candidates.map((member) => (
									<option key={member.userId} value={member.userId}>
										{fullName(member)}
									</option>
								))}
							</Select>
						)}
					</FormField>
					<button
						type="button"
						aria-disabled={saving || !picked}
						onClick={() => void add()}
						className={`${buttonSecondaryClass} min-h-10 any-pointer-coarse:min-h-11`}
					>
						Add
					</button>
				</div>
			)}
		</section>
	);
}
