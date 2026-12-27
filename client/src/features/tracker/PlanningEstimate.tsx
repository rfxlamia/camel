import { Clock } from "lucide-react";
import { type RefObject, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { buttonPrimaryClass } from "../../shared/atomClasses";
import { dialogRoot } from "../../shared/ModalDialog";
import { TrackerPropertyPicker } from "../../shared/TrackerPropertyPicker";
import { useAnchoredPopover } from "../../shared/useAnchoredPopover";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { saveEstimatePart } from "../../shared/workItemMutations";
import { EstimateTimeFields, timeText } from "./EstimateTimeFields";
import {
	formatEstimate,
	formatMinutes,
	itemEstimate,
	readTime,
} from "./estimateTime";
import { usePlanningFields } from "./PlanningFields";
import type { EstimatePerson, WorkItem } from "./trackerTypes";
import { refusalOf, useItemEstimate } from "./useItemEstimate";

export function PlanningEstimate({ item }: { item: WorkItem }) {
	const [open, setOpen] = useState(false);
	const anchorRef = useRef<HTMLButtonElement>(null);
	const popoverRef = useRef<HTMLDivElement>(null);
	const close = () => {
		setOpen(false);
		anchorRef.current?.focus();
	};
	const style = useAnchoredPopover({
		open,
		anchorRef,
		popoverRef,
		onClose: (reason) => (reason === "escape" ? close() : setOpen(false)),
		fallbackWidth: 300,
		fallbackHeight: 360,
	});
	const estimate = itemEstimate(item);
	const label = formatEstimate(estimate);
	return (
		<div className="relative min-w-0 w-fit max-w-full">
			<button
				type="button"
				ref={anchorRef}
				aria-label={`Estimate ${item.key}`}
				title={label}
				aria-expanded={open}
				aria-haspopup="dialog"
				disabled={item.projectArchived}
				className="flex min-h-8 min-w-8 max-w-full cursor-pointer items-center rounded-md px-1 text-muted text-xs hover:bg-primary-100 hover:text-link focus-visible:outline-focus any-pointer-coarse:min-h-11 any-pointer-coarse:min-w-11"
				onClick={() => setOpen(!open)}
			>
				{estimate.minutes === null ? (
					<Clock size={16} aria-hidden />
				) : (
					<span className="text-left">{label}</span>
				)}
			</button>
			{open &&
				createPortal(
					<div
						ref={popoverRef}
						style={style}
						role="dialog"
						aria-label={`Estimate for ${item.key}`}
						className="max-h-[calc(100dvh-1rem)] w-76 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-lg border border-line bg-white p-3 text-content text-sm shadow-lg"
					>
						<EstimateEditor item={item} close={close} popoverRef={popoverRef} />
					</div>,
					dialogRoot(anchorRef.current),
				)}
		</div>
	);
}

function EstimateEditor({
	popoverRef,
	item,
	close,
}: {
	item: WorkItem;
	close: () => void;
	popoverRef: RefObject<HTMLDivElement | null>;
}) {
	const { workspaceId, onReload } = usePlanningFields();
	const { user } = useWorkspace();
	const { loaded, reload } = useItemEstimate(workspaceId, item, 0);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const save = async (person: EstimatePerson, minutes: number | null) => {
		if (saving) return;
		const editor = popoverRef.current;
		setSaving(true);
		setError("");
		try {
			await saveEstimatePart(workspaceId, item.key, person.id, {
				minutes,
				from: person.minutes,
			});
		} catch (err) {
			setError(
				refusalOf(err)?.message ?? "Couldn't save the estimate. Try again.",
			);
			await reload();
			setSaving(false);
			return;
		}
		if (editor && editor === popoverRef.current) close();
		await onReload();
	};
	if (!loaded) return <p>Loading estimate…</p>;
	if (loaded.kind === "failed")
		return (
			<button type="button" onClick={() => void reload()}>
				Couldn't load estimate. Retry
			</button>
		);
	if (loaded.kind === "none") return <p>Estimates are unavailable.</p>;
	const { estimate } = loaded;
	const editable = estimate.people.filter(
		(person) => estimate.canManage || person.id === user?.id,
	);
	return (
		<>
			{error && (
				<p role="alert" className="mb-2 text-error-900">
					{error}
				</p>
			)}
			{estimate.source === "subtasks" ? (
				<p>Adds up its Subtasks.</p>
			) : estimate.people.length === 0 ? (
				<p>Assign someone to estimate this.</p>
			) : (
				<fieldset disabled={saving} className="space-y-2">
					{estimate.people.map((person) =>
						editable.includes(person) ? (
							<PersonEstimate
								key={person.id + ":" + person.minutes}
								person={person}
								initialOpen={editable.length === 1}
								onSave={(minutes) => void save(person, minutes)}
							/>
						) : (
							<p key={person.id}>
								{person.displayName} ·{" "}
								{person.minutes === null
									? "Not estimated"
									: formatMinutes(person.minutes)}
							</p>
						),
					)}
					{saving && <p role="status">Saving…</p>}
				</fieldset>
			)}
		</>
	);
}

function PersonEstimate({
	person,
	initialOpen,
	onSave,
}: {
	person: EstimatePerson;
	initialOpen: boolean;
	onSave: (minutes: number | null) => void;
}) {
	const [open, setOpen] = useState(initialOpen);
	const [custom, setCustom] = useState(false);
	const [value, setValue] = useState(() => timeText(person.minutes));
	const [error, setError] = useState("");
	const options = [15, 30, 60, 120, 240, 480].map((minutes) => ({
		id: String(minutes),
		label: formatMinutes(minutes),
		selected: person.minutes === minutes,
	}));
	options.push({ id: "custom", label: "Custom duration", selected: false });
	if (person.minutes !== null)
		options.push({ id: "clear", label: "Clear estimate", selected: false });
	return (
		<div data-owns-escape={open ? "" : undefined}>
			<p className="mb-1 truncate font-semibold">{person.displayName}</p>
			<TrackerPropertyPicker
				placeholder="Set estimate"
				value={
					person.minutes === null ? undefined : formatMinutes(person.minutes)
				}
				searchPlaceholder="Search durations"
				icon={<Clock size={14} />}
				options={options}
				open={open}
				onOpenChange={setOpen}
				inFlow
				numberKeys={false}
				onSelect={(id) => {
					if (id === "custom") setCustom(true);
					else onSave(id === "clear" ? null : Number(id));
				}}
			/>
			{custom && !open && (
				<form
					className="mt-2 flex flex-wrap items-end gap-2"
					onSubmit={(event) => {
						event.preventDefault();
						const result = readTime(value.hours, value.minutes);
						if ("error" in result) setError(result.error);
						else onSave(result.minutes);
					}}
				>
					<EstimateTimeFields
						value={value}
						onChange={setValue}
						invalid={!!error}
					/>
					<button type="submit" className={buttonPrimaryClass}>
						Save
					</button>
					{error && (
						<p role="alert" className="text-error-900">
							{error}
						</p>
					)}
				</form>
			)}
		</div>
	);
}
