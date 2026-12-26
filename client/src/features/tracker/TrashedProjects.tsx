// #564: the deleted projects in Trash. Each comes back with what was deleted
// with it, under another name when its own is taken by now.
import { Folder } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ProjectIcon } from "../../shared/ProjectIcon";
import { FormField, Input } from "../../shared/ui";
import { workText } from "./projectDeletion";
import { deletedLine, trashRowButton } from "./trashRow";
import type { TrashedProject } from "./trashTypes";

interface Props {
	projects: TrashedProject[];
	busy: boolean;
	/** Resolves to the reason when another name is needed, else to null. */
	onRestore: (id: number, name?: string) => Promise<string | null>;
}

export function TrashedProjects({ projects, busy, onRestore }: Props) {
	if (projects.length === 0) return null;
	return (
		<ul
			aria-label="Projects"
			className="mt-3 divide-y divide-line border-line border-t"
		>
			{projects.map((project) => (
				<ProjectRow
					key={project.id}
					project={project}
					busy={busy}
					onRestore={onRestore}
				/>
			))}
		</ul>
	);
}

function ProjectRow({
	project,
	busy,
	onRestore,
}: Omit<Props, "projects"> & { project: TrashedProject }) {
	const { id, name, archived } = project;
	const [taken, setTaken] = useState<string | null>(null);
	const [draft, setDraft] = useState(name);
	const formRef = useRef<HTMLFormElement>(null);
	const asks = taken !== null;
	useEffect(() => {
		if (asks) formRef.current?.querySelector("input")?.focus();
	}, [asks]);

	const restore = async (newName?: string) => {
		if (busy) return;
		setTaken(await onRestore(id, newName));
	};
	const work = workText(project.counts);

	return (
		<li className="py-2">
			<div className="flex items-start gap-2">
				<ProjectIcon
					name={project.icon}
					size={16}
					fallback={<Folder size={16} aria-hidden />}
				/>
				<div className="min-w-0 flex-1">
					<p className="wrap-anywhere text-sm">{name}</p>
					<p className="text-muted text-xs">
						{[archived ? "Archived project" : "Project", work]
							.filter(Boolean)
							.join(" · ")}
					</p>
					<p className="text-muted text-xs">{deletedLine(project)}</p>
				</div>
				{!asks && (
					<button
						type="button"
						aria-label={`Restore ${name}`}
						aria-disabled={busy}
						onClick={() => void restore()}
						className={trashRowButton}
					>
						Restore
					</button>
				)}
			</div>
			{asks && (
				<form
					ref={formRef}
					className="mt-2"
					onSubmit={(event) => {
						event.preventDefault();
						if (draft.trim()) void restore(draft.trim());
					}}
				>
					<FormField
						id={`restore-name-${id}`}
						label={`New name for ${name}`}
						error={taken}
					>
						{(field) => (
							<Input
								{...field}
								value={draft}
								maxLength={200}
								onChange={(event) => setDraft(event.target.value)}
							/>
						)}
					</FormField>
					<button
						type="submit"
						aria-disabled={busy || !draft.trim()}
						className={`${trashRowButton} mt-2`}
					>
						Restore with this name
					</button>
				</form>
			)}
		</li>
	);
}
