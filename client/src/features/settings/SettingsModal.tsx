import { X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { AiPanel } from "./AiTokens";
import { AppearancePanel } from "./AppearancePanel";
import { focusableIn } from "./ConfirmActionDialog";
import { ConnectedAccounts } from "./ConnectedAccounts";
import { SecurityPanel } from "./SecurityPanel";
import { ProfileSettingsPanel, WorkspaceSettingsPanel } from "./SettingsPanels";

export type SettingsSectionId =
	| "security"
	| "ai"
	| "connections"
	| "profile"
	| "appearance"
	| "workspace"
	| "members"
	| "integrations";

const GROUPS = [
	{
		name: "Personal",
		items: [
			{ id: "profile", label: "Profile" },
			{ id: "ai", label: "AI Integrations" },
			{ id: "connections", label: "Connected accounts" },
			{ id: "security", label: "Security" },
			{ id: "appearance", label: "Appearance" },
		],
	},
	{
		name: "Workspace",
		items: [
			{ id: "workspace", label: "General" },
			{ id: "members", label: "Members" },
			{ id: "integrations", label: "Integrations" },
		],
	},
] as const;

const sections = GROUPS.flatMap((group) => [...group.items]);
const navBase =
	"flex shrink-0 whitespace-nowrap items-center justify-center md:justify-start md:flex-none md:w-full rounded-md px-1 md:px-2.5 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";
const navActive = `${navBase} bg-selected font-medium text-selected-text`;
const navIdle = `${navBase} text-label hover:bg-body/5 hover:text-body`;

export interface SettingsModalProps {
	section: SettingsSectionId;
	focusInvite: boolean;
	onSectionChange: (section: SettingsSectionId) => void;
	onClose: () => void;
}

/**
 * Settings dialog over the current view (#325). Nested confirms inside the
 * sections render their own `aria-modal` overlays; while one is open, Escape
 * belongs to it, so this dialog only closes when none is open.
 * No transform/filter on these containers: nested `fixed` overlays must stay
 * positioned against the viewport.
 */
export function SettingsModal({
	section,
	focusInvite,
	onSectionChange,
	onClose,
}: SettingsModalProps) {
	const titleId = useId();
	const panelRef = useRef<HTMLDivElement>(null);

	const activeButton = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		if (activeButton.current?.dataset.section === section)
			activeButton.current.scrollIntoView?.({
				block: "nearest",
				inline: "nearest",
			});
	}, [section]);
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;
	// Set only when the press starts on the backdrop, so a text selection
	// dragged out of the panel does not close Settings.
	const downOnBackdrop = useRef(false);

	useEffect(() => {
		// Children focus first (the invite field); only take focus if none did.
		const panel = panelRef.current;
		if (panel && !panel.contains(document.activeElement)) panel.focus();
	}, []);

	useEffect(() => {
		// Listens on the document (capture) so Escape and Tab still work when
		// the focused control vanished and focus fell back to <body>.
		function onKeyDown(event: globalThis.KeyboardEvent) {
			const panel = panelRef.current;
			if (!panel) return;
			if (event.key !== "Escape" && event.key !== "Tab") return;
			const target = event.target as Element | null;
			const onPage =
				target === document.body || target === document.documentElement;
			if (!onPage && !(target && panel.contains(target))) return;
			if (target?.closest?.("[data-owns-escape]")) return;
			if (panel.querySelector('[aria-modal="true"]')) return;
			if (event.key === "Escape") {
				// Board, card and sheet Escape handlers behind the modal stay quiet.
				event.stopPropagation();
				onCloseRef.current();
				return;
			}
			// Only the selected option is a Tab stop in a native radio group.
			const items = focusableIn(panel).filter(
				(item) =>
					!item.matches(
						'input:is([name="color-mode"],[name="appearance-theme"]):not(:checked)',
					),
			);
			const first = items[0];
			const last = items[items.length - 1];
			if (!first || !last) return;
			const active = document.activeElement;
			const outside = !active || !panel.contains(active);
			if (event.shiftKey && (outside || active === first || active === panel)) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && (outside || active === last)) {
				event.preventDefault();
				first.focus();
			}
		}
		document.addEventListener("keydown", onKeyDown, true);
		return () => document.removeEventListener("keydown", onKeyDown, true);
	}, []);

	return (
		<div
			data-testid="settings-backdrop"
			data-app-ui
			className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/40 p-0 md:p-6"
			onMouseDown={(e) => {
				downOnBackdrop.current = e.target === e.currentTarget;
			}}
			onClick={(e) => {
				const pressedHere = downOnBackdrop.current;
				downOnBackdrop.current = false;
				if (pressedHere && e.target === e.currentTarget) onClose();
			}}
		>
			<div
				ref={panelRef}
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				tabIndex={-1}
				className="flex h-full w-full flex-col overflow-hidden bg-elevated shadow-xl outline-none md:h-[min(85dvh,760px)] md:max-w-4xl md:rounded-xl"
			>
				<div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
					<h2 id={titleId} className="text-lg font-semibold text-content">
						Settings
					</h2>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close settings"
						className="inline-flex size-11 items-center justify-center rounded-pill text-muted hover:bg-body/5 hover:text-body focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
					>
						<X size={18} aria-hidden />
					</button>
				</div>
				<div className="flex min-h-0 flex-1 flex-col md:flex-row">
					<nav
						aria-label="Settings sections"
						className="flex shrink-0 gap-2 overflow-auto md:min-h-0 border-b border-line p-2 md:w-52 md:flex-col md:border-r md:border-b-0"
					>
						{GROUPS.map(({ name, items }) => (
							<fieldset key={name} className="flex shrink-0 gap-1 md:flex-col">
								<legend className="px-2 py-1 text-xs font-medium text-muted">
									{name}
								</legend>
								{items.map(({ id, label }) => (
									<button
										key={id}
										data-section={id}
										ref={section === id ? activeButton : undefined}
										type="button"
										aria-current={section === id ? "page" : undefined}
										className={section === id ? navActive : navIdle}
										onClick={() => onSectionChange(id)}
									>
										{label}
									</button>
								))}
							</fieldset>
						))}
					</nav>
					<div
						key={section}
						className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6"
					>
						<h3 className="mb-4 text-md font-semibold text-content">
							{sections.find((item) => item.id === section)?.label}
						</h3>
						{section === "security" ? (
							<SecurityPanel />
						) : section === "ai" ? (
							<AiPanel />
						) : section === "connections" ? (
							<ConnectedAccounts />
						) : section === "profile" ? (
							<ProfileSettingsPanel />
						) : section === "appearance" ? (
							<AppearancePanel />
						) : (
							<WorkspaceSettingsPanel
								section={section}
								focusInvite={focusInvite}
							/>
						)}
					</div>
				</div>
			</div>
		</div>
	);
}
