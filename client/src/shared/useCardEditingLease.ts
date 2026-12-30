import { useCallback, useEffect, useRef, useState } from "react";
import { useCardEditingContext } from "./cardEditingContext";

let fallbackSequence = 0;
function sessionId() {
	return (
		globalThis.crypto?.randomUUID?.() ??
		`${Date.now().toString(36)}-${++fallbackSequence}-${Math.random().toString(36).slice(2)}`
	);
}
/** Focus from portaled picker fields still bubbles through the React boundary. */
export function isCardEditingField(target: EventTarget | null): boolean {
	return (
		target instanceof Element &&
		!!target.closest(
			'input,textarea,select,[role="combobox"],[role="option"],[role="listbox"],[role="dialog"],[role="menuitem"],[aria-haspopup]',
		)
	);
}
export function useCardEditingLease(
	cardId: number | null,
	controlledEditing?: boolean,
) {
	const context = useCardEditingContext(),
		write = context?.write,
		scope = context?.scope ?? "none";
	const [phase, setPhase] = useState({ scope, cardId, editing: false });
	const focused = useRef(false);
	if (phase.scope !== scope || phase.cardId !== cardId) {
		focused.current = false;
		setPhase({ scope, cardId, editing: false });
	}
	const begin = useCallback(() => {
		if (!write || cardId === null) return;
		setPhase((previous) =>
			previous.scope === scope && previous.cardId === cardId && previous.editing
				? previous
				: { scope, cardId, editing: true },
		);
	}, [scope, cardId, write]);
	const end = useCallback(() => {
		setPhase((previous) =>
			previous.scope === scope && previous.cardId === cardId && previous.editing
				? { ...previous, editing: false }
				: previous,
		);
	}, [scope, cardId]);
	const focus = useCallback(() => {
		focused.current = true;
		begin();
	}, [begin]);
	const blur = useCallback(() => {
		focused.current = false;
		queueMicrotask(() => {
			if (!focused.current) end();
		});
	}, [end]);
	const editing =
		controlledEditing ??
		(phase.scope === scope && phase.cardId === cardId && phase.editing);
	useEffect(() => {
		if (!editing || cardId === null || !write) return;
		const token = sessionId();
		let active = true,
			pending: Promise<void> | null = null;
		const beat = () => {
			if (!active || pending) return;
			pending = write(cardId, token, true)
				.catch(() => undefined)
				.finally(() => {
					pending = null;
				});
		};
		beat();
		const timer = setInterval(beat, 10000);
		return () => {
			active = false;
			clearInterval(timer);
			const finish = () => {
				void write(cardId, token, false).catch(() => undefined);
			};
			if (pending) void pending.finally(finish);
			else finish();
		};
	}, [editing, cardId, write]);
	return { begin, end, focus, blur };
}

/** Parts of the drawer that save on their own, without editing this task. */
export function outsideCardLease(target: EventTarget): boolean {
	return target instanceof Element && !!target.closest("[data-no-card-lease]");
}
