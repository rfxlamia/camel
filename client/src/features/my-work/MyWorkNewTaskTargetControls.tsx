import { Select } from "../../shared/ui";
import { FOCUS_RING } from "./myWorkNewTaskStyles";

const LABEL = "font-medium text-neutral-600 text-xs";

export function WorkspaceSelect({
	workspaces,
	workspaceId,
	disabled,
	onChange,
}: {
	workspaces: ReadonlyArray<{ id: number; name: string }>;
	workspaceId: number | "";
	disabled: boolean;
	onChange: (workspaceId: number) => void;
}) {
	return (
		<div className="flex flex-col gap-1">
			<label htmlFor="my-work-new-task-workspace" className={LABEL}>
				Workspace
			</label>
			<Select
				variant="compact"
				id="my-work-new-task-workspace"
				value={workspaceId}
				onChange={(e) => onChange(Number(e.target.value))}
				disabled={disabled}
				className="min-w-0"
			>
				{workspaces.map((w) => (
					<option key={w.id} value={w.id}>
						{w.name}
					</option>
				))}
			</Select>
		</div>
	);
}

export function ColumnsRetry({ onRetry }: { onRetry: () => void }) {
	return (
		<div className="flex h-9 items-center gap-2 self-end text-neutral-600 text-sm">
			<span>Couldn't load columns.</span>
			<button
				type="button"
				onClick={onRetry}
				className={`rounded-full px-2 py-1 font-medium text-primary-600 text-sm hover:bg-primary-100 ${FOCUS_RING}`}
			>
				Retry
			</button>
		</div>
	);
}
