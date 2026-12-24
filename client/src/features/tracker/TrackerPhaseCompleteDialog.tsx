import { TriangleAlert } from "lucide-react";
import { type RefObject, useEffect, useId, useRef, useState } from "react";
import { ModalDialog } from "../../shared/ModalDialog";
import { FormField, Textarea } from "../../shared/ui";
import {
	primaryButtonClass,
	secondaryButtonClass,
} from "./trackerDialogButtons";
import type { TrackerPhase } from "./trackerTypes";
import { PhaseChangeError } from "./useTrackerPhaseCompletion";

const REASON_MAX = 500;

interface Props {
	phase: TrackerPhase;
	/** Tasks of the phase that are neither done nor canceled. */
	openTasks: number;
	onConfirm: (reason?: string) => Promise<unknown>;
	onClose: () => void;
	returnFocusRef?: RefObject<HTMLElement | null>;
}

/** Asks before a phase is completed; with open Tasks it also needs a reason. */
export function TrackerPhaseCompleteDialog({
	phase,
	openTasks,
	onConfirm,
	onClose,
	returnFocusRef,
}: Props) {
	const id = useId();
	const reasonRef = useRef<HTMLTextAreaElement>(null);
	const confirmRef = useRef<HTMLButtonElement>(null);
	const [reason, setReason] = useState("");
	// The server counts too: stale data can make it ask when this did not.
	const [serverWantsReason, setServerWantsReason] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const savingRef = useRef(false);
	const needsReason = openTasks > 0 || serverWantsReason;
	const blocked = needsReason && reason.trim() === "";

	// ModalDialog reopens when its focus ref changes, so the ref stays fixed.
	useEffect(() => {
		if (needsReason) reasonRef.current?.focus();
	}, [needsReason]);

	const confirm = async () => {
		if (savingRef.current || blocked) return;
		savingRef.current = true;
		setSaving(true);
		setError(null);
		try {
			await onConfirm(needsReason ? reason.trim() : undefined);
			onClose();
		} catch (err) {
			if (err instanceof PhaseChangeError && err.needsReason) {
				setServerWantsReason(true);
			}
			setError(
				err instanceof Error ? err.message : "Couldn't complete the phase.",
			);
		} finally {
			savingRef.current = false;
			setSaving(false);
		}
	};

	return (
		<ModalDialog
			title={`Complete ${phase.name}?`}
			busy={saving}
			onClose={onClose}
			initialFocusRef={confirmRef}
			returnFocusRef={returnFocusRef}
		>
			<form
				noValidate
				className="mt-4 flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					void confirm();
				}}
			>
				{needsReason ? (
					<>
						<p
							id={`${id}-warning`}
							className="flex items-start gap-2 text-sm text-warning-900"
						>
							<TriangleAlert
								size={16}
								className="mt-0.5 shrink-0"
								aria-hidden
							/>
							<span>
								{openTasks > 0
									? `This phase has ${openTasks} open ${openTasks === 1 ? "task" : "tasks"}. They stay open after you complete it.`
									: "This phase has open tasks. They stay open after you complete it."}
							</span>
						</p>
						<FormField
							id={`${id}-reason`}
							label="Reason for completing it now"
							hint={`${reason.length} of ${REASON_MAX} characters`}
							describedBy={`${id}-warning`}
						>
							{(field) => (
								<Textarea
									{...field}
									ref={reasonRef}
									value={reason}
									rows={3}
									maxLength={REASON_MAX}
									required
									onChange={(event) => setReason(event.target.value)}
									className="w-full"
								/>
							)}
						</FormField>
					</>
				) : (
					<p className="text-muted text-sm">
						This phase has no open tasks. Completing it records today as the day
						it was finished.
					</p>
				)}
				{error && (
					<p role="alert" className="text-error-700 text-sm">
						{error}
					</p>
				)}
				<div className="flex justify-end gap-2">
					<button
						type="button"
						aria-disabled={saving}
						onClick={() => {
							if (!saving) onClose();
						}}
						className={secondaryButtonClass}
					>
						Cancel
					</button>
					<button
						ref={confirmRef}
						type="submit"
						aria-disabled={saving || blocked}
						className={primaryButtonClass}
					>
						Complete phase
					</button>
				</div>
			</form>
		</ModalDialog>
	);
}
