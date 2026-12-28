import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { useGantt } from "../../shared/gantt";
import type { BarPlacement } from "../../shared/gantt/ganttDates";
import type { TrackerDependency, WorkItem } from "./trackerTypes";

type Endpoint = { id: number; side: "start" | "end" };
type LinkControls = {
	pending: Endpoint | null;
	choose: (source: Endpoint, target?: number) => void;
	cancel: () => void;
};
const LinkContext = createContext<LinkControls | null>(null);

export function TimelineLinks({
	children,
	links,
	add,
}: {
	children: ReactNode;
	links: TrackerDependency[];
	add?: (link: TrackerDependency) => Promise<void>;
}) {
	const [pending, setPending] = useState<Endpoint | null>(null);
	const [error, setError] = useState("");
	const [saving, setSaving] = useState(false);
	const cancel = useCallback(() => setPending(null), []);
	useEffect(() => {
		if (!pending) return;
		function outside(e: PointerEvent) {
			if (
				!(e.target instanceof Element && e.target.closest("[data-link-task]"))
			)
				setPending(null);
		}
		function onEscape(e: KeyboardEvent) {
			if (e.key === "Escape") setPending(null);
		}
		document.addEventListener("pointerdown", outside);
		document.addEventListener("keydown", onEscape);
		return () => {
			document.removeEventListener("pointerdown", outside);
			document.removeEventListener("keydown", onEscape);
		};
	}, [pending]);
	function choose(source: Endpoint, target?: number) {
		if (!add || saving) return;
		setError("");
		if (target === undefined) {
			setPending(source);
			return;
		}
		cancel();
		if (source.id === target) return;
		const [predecessorId, successorId] =
			source.side === "end" ? [source.id, target] : [target, source.id];
		if (
			links.some(
				(link) =>
					link.predecessorId === predecessorId &&
					link.successorId === successorId,
			)
		) {
			setError("These tasks are already linked.");
			return;
		}
		setSaving(true);
		add({ predecessorId, successorId })
			.catch((err: Error) => setError(err.message))
			.finally(() => setSaving(false));
	}
	return (
		<LinkContext.Provider
			value={add && !saving ? { pending, choose, cancel } : null}
		>
			{error && (
				<p role="alert" className="px-6 pb-2 text-sm text-error-700">
					{error}
				</p>
			)}
			{pending && (
				<p
					role="status"
					className="fixed bottom-6 left-1/2 z-40 -translate-x-1/2 rounded-lg bg-ink px-4 py-2 text-sm text-white shadow-lg"
				>
					Select a connection point on another task. Press Esc to cancel.
				</p>
			)}
			{children}
		</LinkContext.Provider>
	);
}

type Point = { x: number; y: number };
type Drag = { source: Endpoint; origin: Point; pointer: number; start: Point };

export function TimelineLinkHandles({
	item,
	bar,
}: {
	item: WorkItem;
	bar: BarPlacement;
}) {
	const controls = useContext(LinkContext);
	const { days } = useGantt();
	const drag = useRef<Drag | null>(null);
	const [preview, setPreview] = useState<{ from: Point; to: Point } | null>(
		null,
	);
	const suppressClick = useRef(false);
	function reset() {
		drag.current = null;
		setPreview(null);
	}
	// A filter or live update can remove the chosen endpoint between clicks.
	const cancelSelection =
		controls?.pending?.id === item.id && !item.projectArchived
			? controls.cancel
			: undefined;
	useLayoutEffect(() => cancelSelection, [cancelSelection]);
	if (!controls || item.projectArchived) return null;
	function handle(side: Endpoint["side"], boundary: boolean) {
		const source = { id: item.id, side };
		const title = side === "end" ? "Blocks" : "Blocked by";
		const active =
			controls?.pending?.id === item.id && controls.pending.side === side;
		return (
			<button
				type="button"
				data-link-task={item.id}
				data-side={side}
				data-boundary={boundary || undefined}
				className="timeline-link"
				data-choosing={Boolean(controls?.pending) || undefined}
				aria-label={`${title}: ${item.key}`}
				aria-pressed={active}
				title={`${title} · Drag to another task`}
				onPointerDown={(e) => {
					if (e.button !== 0 || drag.current) return;
					const button = e.currentTarget;
					button.focus({ preventScroll: true });
					button.setPointerCapture?.(e.pointerId);
					const rect = button.getBoundingClientRect();
					suppressClick.current = false;
					drag.current = {
						source,
						start: { x: e.clientX, y: e.clientY },
						pointer: e.pointerId,
						origin: {
							x: rect.left + rect.width / 2,
							y: rect.top + rect.height / 2,
						},
					};
				}}
				onPointerMove={(e) => {
					const current = drag.current;
					if (!current || current.pointer !== e.pointerId) return;
					const { origin } = current;
					if (
						Math.hypot(
							e.clientX - current.start.x,
							e.clientY - current.start.y,
						) < 5 &&
						!suppressClick.current
					)
						return;
					suppressClick.current = true;
					setPreview({ from: origin, to: { x: e.clientX, y: e.clientY } });
				}}
				onPointerUp={(e) => {
					const current = drag.current;
					if (!current || current.pointer !== e.pointerId) return;
					reset();
					if (!suppressClick.current) return;
					const hit = document.elementFromPoint(e.clientX, e.clientY);
					const bar = hit?.closest("[data-gantt-feature]");
					const target =
						bar?.querySelector<HTMLElement>("[data-link-task]")?.dataset
							.linkTask;
					if (
						target &&
						bar?.closest(".project-timeline") ===
							e.currentTarget.closest(".project-timeline")
					)
						controls?.choose(current.source, Number(target));
					else controls?.cancel();
				}}
				onPointerCancel={reset}
				onLostPointerCapture={reset}
				onKeyDown={(e) => {
					if (e.key === "Escape") {
						suppressClick.current = true;
						reset();
						controls?.cancel();
					}
				}}
				onClick={(e) => {
					if (suppressClick.current && e.detail !== 0) return;
					if (controls?.pending) controls.choose(controls.pending, item.id);
					else controls?.choose(source);
				}}
			>
				<span />
			</button>
		);
	}
	return (
		<>
			{handle("start", bar.startCol === 0)}
			{handle("end", bar.startCol + bar.span === days)}
			{preview &&
				createPortal(
					<svg
						data-testid="link-preview"
						aria-hidden="true"
						className="pointer-events-none fixed inset-0 z-50 h-full w-full text-primary-600"
					>
						<line
							x1={preview.from.x}
							y1={preview.from.y}
							x2={preview.to.x}
							y2={preview.to.y}
							stroke="currentColor"
							strokeWidth={2}
							strokeDasharray="5 3"
						/>
						<circle
							cx={preview.to.x}
							cy={preview.to.y}
							r={5}
							fill="currentColor"
						/>
					</svg>,
					document.body,
				)}
		</>
	);
}
