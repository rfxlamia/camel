import {
	type FormEvent,
	useCallback,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { api } from "../../api";
import type { ApiError } from "../../shared/apiRequest";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { ModalDialog } from "../../shared/ModalDialog";
import { useShowToast } from "../../shared/ToastContext";
import { formatDateRange } from "../../shared/trackerUtils";
import { FormField, Input } from "../../shared/ui";
import { EstimateDialogFooter } from "./EstimateDialogFooter";
import type { AskablePerson, AskScope } from "./trackerEstimateApi";
import { refusalOf } from "./useItemEstimate";

type Loaded =
	| { kind: "loading" }
	| { kind: "ready"; people: AskablePerson[] }
	| { kind: "failed"; error: string };

const nameList = new Intl.ListFormat("en", { type: "conjunction" });

/** What is missing from them, and whether they know. */
function describe({ missing, asked, dueDate }: AskablePerson): string {
	const lacks = `${missing} ${missing === 1 ? "estimate" : "estimates"} missing`;
	if (asked === 0) return lacks;
	const by = dueDate ? `, by ${formatDateRange(null, dueDate)}` : "";
	return `${lacks}. ${asked < missing ? `Asked for ${asked}` : "Asked"}${by}`;
}

/** Asks people for the times that are missing in a Task or a sprint (#410). */
export function EstimateAskDialog({
	workspaceId,
	scope,
	onAsked,
	onClose,
}: {
	workspaceId: number;
	scope: AskScope;
	onAsked?: () => void;
	onClose: () => void;
}) {
	const showToast = useShowToast();
	const id = useId();
	const dueRef = useRef<HTMLInputElement>(null);
	const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });
	/** What was changed by hand; the others follow from who was asked. */
	const [choices, setChoices] = useState<ReadonlyMap<number, boolean>>(
		new Map(),
	);
	const [dueDate, setDueDate] = useState("");
	const [errors, setErrors] = useState<{ form?: string; dueDate?: string }>({});
	const [saving, setSaving] = useState(false);
	const savingRef = useRef(false);

	const target = "key" in scope ? scope.key : scope.sprintId;
	const load = useCallback(async (): Promise<Loaded> => {
		const from: AskScope =
			typeof target === "string" ? { key: target } : { sprintId: target };
		try {
			const { people } = await api.listAskablePeople(workspaceId, from);
			return { kind: "ready", people };
		} catch (err) {
			return {
				kind: "failed",
				error:
					refusalOf(err)?.message ??
					"Couldn't load who can be asked. Check your connection and try again.",
			};
		}
	}, [workspaceId, target]);
	useEffect(() => {
		let gone = false;
		void load().then((next) => {
			if (!gone) setLoaded(next);
		});
		return () => {
			gone = true;
		};
	}, [load]);

	const people = loaded.kind === "ready" ? loaded.people : [];
	const isChosen = (person: AskablePerson) =>
		choices.get(person.id) ?? person.asked < person.missing;

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		if (savingRef.current) return;
		const chosen = people.filter(isChosen);
		// A half-typed date reads as empty.
		if (dueRef.current?.validity.badInput) {
			setErrors({ dueDate: "Enter a full date, or leave it empty." });
			dueRef.current.focus();
			return;
		}
		if (chosen.length === 0) {
			setErrors({ form: "Choose at least one person." });
			return;
		}
		savingRef.current = true;
		setSaving(true);
		setErrors({});
		try {
			await api.askForEstimates(workspaceId, scope, {
				userIds: chosen.map((person) => person.id),
				dueDate: dueDate || null,
			});
			const names = chosen.map(({ displayName }) => displayName);
			showToast(
				names.length > 3
					? `Asked ${names.length} people.`
					: `Asked ${nameList.format(names)}.`,
				"success",
			);
			onAsked?.();
			onClose();
		} catch (err) {
			const refusal = refusalOf(err);
			const fields = (err as ApiError).fieldErrors as
				| Record<string, string>
				| undefined;
			if (fields?.dueDate) {
				setErrors({ dueDate: fields.dueDate });
				dueRef.current?.focus();
			} else {
				setErrors({
					form:
						refusal?.message ??
						"Couldn't ask. Check your connection and try again.",
				});
			}
			if (fields?.userIds) {
				const next = await load();
				if (next.kind === "ready") setLoaded(next);
			}
		} finally {
			savingRef.current = false;
			setSaving(false);
		}
	};

	return (
		<ModalDialog title="Ask for estimates" busy={saving} onClose={onClose}>
			{loaded.kind === "loading" && (
				<p className="mt-2 text-muted text-sm">Loading…</p>
			)}
			{loaded.kind === "failed" && (
				<div className="mt-2 flex flex-wrap items-center gap-3">
					<p role="alert" className="text-error-700 text-sm">
						{loaded.error}
					</p>
					<button
						type="button"
						className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
						onClick={() => {
							setLoaded({ kind: "loading" });
							void load().then(setLoaded);
						}}
					>
						Try again
					</button>
				</div>
			)}
			{loaded.kind === "ready" && people.length === 0 && (
				<p className="mt-2 text-muted text-sm">
					Nobody to ask. Every assignee has estimated, or nobody is assigned
					yet.
				</p>
			)}
			{people.length > 0 && (
				<form onSubmit={(event) => void submit(event)} noValidate>
					<fieldset aria-describedby={errors.form && `${id}-error`}>
						<legend className="mt-2 text-muted text-sm">
							Each person gets one notification.
						</legend>
						<ul className="mt-2 divide-y divide-line">
							{people.map((person) => (
								<li key={person.id}>
									<label className="flex min-h-11 items-center gap-3 py-2">
										<input
											type="checkbox"
											checked={isChosen(person)}
											aria-labelledby={`${id}-${person.id}-name`}
											aria-describedby={`${id}-${person.id}`}
											onChange={({ target: { checked } }) => {
												setChoices((now) =>
													new Map(now).set(person.id, checked),
												);
												setErrors({});
											}}
											className="size-5 shrink-0 accent-primary-600 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
										/>
										<span
											id={`${id}-${person.id}-name`}
											className="min-w-0 flex-1 truncate text-content text-sm"
										>
											{person.displayName}
										</span>
										<span
											id={`${id}-${person.id}`}
											className="text-right text-muted text-sm tabular-nums"
										>
											{describe(person)}
										</span>
									</label>
								</li>
							))}
						</ul>
					</fieldset>
					<FormField
						id={`${id}-due`}
						label="Deadline"
						hint="Optional. They get a reminder on that day."
						error={errors.dueDate}
						className="mt-3"
					>
						{(field) => (
							<Input
								{...field}
								ref={dueRef}
								type="date"
								value={dueDate}
								onChange={(event) => {
									setDueDate(event.target.value);
									setErrors({});
								}}
								className="w-full tabular-nums sm:w-48"
							/>
						)}
					</FormField>
					<EstimateDialogFooter
						errorId={`${id}-error`}
						error={errors.form ?? null}
						saving={saving}
						confirmLabel="Ask"
						onClose={onClose}
					/>
				</form>
			)}
		</ModalDialog>
	);
}
