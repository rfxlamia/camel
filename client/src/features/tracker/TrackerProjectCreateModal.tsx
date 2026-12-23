import { FolderKanban, X } from "lucide-react";
import {
	type FormEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { ApiError, api } from "../../api";
import { Input } from "../../shared/ui";
import ProjectIconField from "./ProjectIconField";
import type { TrackerProject } from "./trackerTypes";

interface Props {
	workspaceId: number;
	onClose: () => void;
	onCreated: (project: TrackerProject) => void;
}

export default function TrackerProjectCreateModal({
	workspaceId,
	onClose,
	onCreated,
}: Props) {
	const [name, setName] = useState("");
	const [icon, setIcon] = useState<string | null>(null);
	const submittingRef = useRef(false);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	// The project may already exist, so a pending create cannot be called off.
	const dismiss = useCallback(() => {
		if (!submittingRef.current) onClose();
	}, [onClose]);

	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			// The icon picker handles its own Escape and marks it prevented.
			if (e.key !== "Escape" || e.defaultPrevented) return;
			dismiss();
		};
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [dismiss]);

	const handleSubmit = async (e?: FormEvent) => {
		e?.preventDefault();
		if (submittingRef.current) return;
		submittingRef.current = true;
		setSubmitting(true);
		setError(null);
		try {
			const trimmed = name.trim();
			const project = await api.createTrackerProject(
				workspaceId,
				icon ? { name: trimmed, icon } : { name: trimmed },
			);
			onCreated(project);
			onClose();
		} catch (err) {
			if (
				err instanceof ApiError &&
				(err.status === 400 || err.status === 409)
			) {
				setError(err.message);
			} else {
				setError("Could not create the project. Try again.");
			}
		} finally {
			submittingRef.current = false;
			setSubmitting(false);
		}
	};

	return (
		<div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-neutral-900/40 p-4 pt-[10vh] backdrop-blur-[2px]">
			<div
				className="absolute inset-0"
				data-testid="tracker-project-create-backdrop"
				onMouseDown={dismiss}
				aria-hidden
			/>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="tracker-project-create-title"
				className="relative w-full max-w-md rounded-xl border border-neutral-200 bg-white shadow-[0_16px_48px_rgba(23,42,62,0.18)]"
			>
				<div className="flex items-center justify-between px-4 pt-3.5 pb-1">
					<div className="flex min-w-0 items-center gap-2">
						<span className="inline-flex items-center gap-1.5 rounded-md bg-neutral-100 px-2 py-1 font-medium text-neutral-700 text-xs">
							<FolderKanban size={13} aria-hidden />
							Tracker
						</span>
						<span className="text-neutral-400" aria-hidden>
							›
						</span>
						<h2
							id="tracker-project-create-title"
							className="truncate font-medium text-neutral-900 text-sm"
						>
							New project
						</h2>
					</div>
					<button
						type="button"
						onClick={dismiss}
						aria-disabled={submitting}
						aria-label="Close"
						className="rounded-md p-1 aria-disabled:opacity-50 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					>
						<X size={16} aria-hidden />
					</button>
				</div>

				<form onSubmit={(e) => void handleSubmit(e)}>
					<div className="px-4 pt-2 pb-3">
						<label
							htmlFor="tracker-project-create-name"
							className="mb-1.5 block font-medium text-neutral-700 text-sm"
						>
							Project name
						</label>
						<Input
							id="tracker-project-create-name"
							type="text"
							value={name}
							onChange={(e) => setName(e.target.value)}
							placeholder="e.g. Rilis v2"
							autoFocus
							variant="compact"
							className="w-full"
						/>
						<div className="mt-3">
							<ProjectIconField value={icon} onChange={setIcon} />
						</div>
					</div>

					<div className="flex items-center justify-end gap-3 border-neutral-200 border-t px-4 py-3">
						{error && (
							<p
								role="alert"
								className="mr-auto text-error-900 text-sm font-medium"
							>
								{error}
							</p>
						)}
						<button
							type="button"
							onClick={dismiss}
							aria-disabled={submitting}
							className="rounded-full px-3 py-1.5 aria-disabled:opacity-50 text-neutral-600 text-sm transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
						>
							Cancel
						</button>
						<button
							type="submit"
							disabled={submitting}
							className="bg-ink px-3 py-1.5 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed"
						>
							Create project
						</button>
					</div>
				</form>
			</div>
		</div>
	);
}
