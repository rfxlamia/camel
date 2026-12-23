import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { useWorkspace } from "../shared/WorkspaceContext";
import PageIdentity, { type PageCrumb } from "./PageIdentity";

interface SlotContextValue {
	slot: HTMLElement | null;
	setSlot: (el: HTMLElement | null) => void;
	claimed: boolean;
	claim: () => () => void;
	leadingClaimed: boolean;
	claimLeading: () => () => void;
}

const SlotContext = createContext<SlotContextValue | null>(null);

/**
 * Lets a routed page replace the app header's default identity (route label)
 * with its own crumbs, title, pills and controls, so a detail page shows one
 * header instead of stacking a second one in the body.
 */
export function PageHeaderSlotProvider({ children }: { children: ReactNode }) {
	const [slot, setSlot] = useState<HTMLElement | null>(null);
	const [claims, setClaims] = useState(0);
	const [leadingClaims, setLeadingClaims] = useState(0);
	const claim = useCallback(() => {
		setClaims((c) => c + 1);
		return () => setClaims((c) => c - 1);
	}, []);
	const claimLeading = useCallback(() => {
		setLeadingClaims((c) => c + 1);
		return () => setLeadingClaims((c) => c - 1);
	}, []);
	const value = useMemo(
		() => ({
			slot,
			setSlot,
			claimed: claims > 0,
			claim,
			leadingClaimed: leadingClaims > 0,
			claimLeading,
		}),
		[slot, claims, claim, leadingClaims, claimLeading],
	);
	return <SlotContext.Provider value={value}>{children}</SlotContext.Provider>;
}

/**
 * Header side: where the page content lands, whether a page claimed it, and
 * whether the page brings its own leading tile in place of the route icon.
 */
export function usePageHeaderSlot() {
	const ctx = useContext(SlotContext);
	return {
		claimed: ctx?.claimed ?? false,
		leadingClaimed: ctx?.leadingClaimed ?? false,
		setSlot: ctx?.setSlot,
	};
}

interface PortalProps {
	crumbs: PageCrumb[];
	title: string;
	editor?: ReactNode;
	meta?: ReactNode;
	actions?: ReactNode;
	/** Replaces the header's route icon tile (e.g. the project's own icon). */
	leading?: ReactNode;
}

/**
 * Page side: renders the page identity into the app header. Without an app
 * header (a page rendered on its own), it renders inline instead.
 */
export function PageHeaderPortal({ leading, ...props }: PortalProps) {
	const ctx = useContext(SlotContext);
	const { activeWorkspace } = useWorkspace();
	const claim = ctx?.claim;
	const claimLeading = ctx?.claimLeading;
	const hasLeading = leading != null;

	useLayoutEffect(() => claim?.(), [claim]);
	useLayoutEffect(
		() => (hasLeading ? claimLeading?.() : undefined),
		[hasLeading, claimLeading],
	);

	const identity = (
		<PageIdentity workspaceName={activeWorkspace?.name} {...props} />
	);
	if (!ctx) {
		return (
			<div
				data-testid="page-header-inline"
				className="flex items-center gap-3 border-b border-neutral-200 px-4 py-4 md:px-6"
			>
				{leading}
				{identity}
			</div>
		);
	}
	// The slot is `display: contents` in the header row, so both land as
	// siblings of the menu button and share its gap.
	return ctx.slot
		? createPortal(
				<>
					{leading}
					{identity}
				</>,
				ctx.slot,
			)
		: null;
}
