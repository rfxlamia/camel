import { useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { ToastHost } from "../../shared/Toast";
import { clearPendingInvite } from "./pendingInvite";
import { useInviteJoin } from "./useInviteJoin";

function Shell({ children }: { children: React.ReactNode }) {
	return (
		<div className="flex min-h-screen items-center justify-center bg-neutral-100 p-4">
			<ToastHost />
			<div className="w-full max-w-sm">
				<div className="mb-6 flex items-baseline justify-center gap-2">
					<img src="/logo.png" alt="" className="inline-block h-6 w-6" />
					<span className="text-lg font-semibold text-primary-900">Camel</span>
				</div>
				<div className="rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
					{children}
				</div>
			</div>
		</div>
	);
}

/** Signed-in landing for a shared workspace invite link. */
export function InviteJoinPage() {
	const { token = "" } = useParams();
	const navigate = useNavigate();
	const { state, joining, join, open, retry } = useInviteJoin(token, () =>
		navigate("/board", { replace: true }),
	);
	const headingRef = useRef<HTMLHeadingElement>(null);
	// The user has landed on the invite, so the waiting token is consumed.
	useEffect(() => clearPendingInvite(), []);
	// Focus the heading whenever the page settles into a new state.
	useEffect(() => {
		if (state.kind !== "loading") headingRef.current?.focus();
	}, [state.kind]);

	if (state.kind === "loading") {
		return (
			<Shell>
				<p role="status" className="text-sm text-neutral-600">
					Checking your invite…
				</p>
			</Shell>
		);
	}

	const alreadyMember =
		state.kind === "member" || (state.kind === "blocked" && !state.joined);
	const heading =
		state.kind === "valid"
			? `You've been invited to ${state.workspace.name}`
			: alreadyMember
				? `You already belong to ${state.workspace.name}`
				: state.kind === "blocked"
					? `You joined ${state.workspace.name}`
					: state.kind === "error"
						? "Couldn't check this invite"
						: "This invite link is no longer valid";

	return (
		<Shell>
			<h1
				ref={headingRef}
				tabIndex={-1}
				className="text-md font-semibold text-neutral-900 outline-none"
			>
				{heading}
			</h1>
			<div aria-live="polite" className="mt-2 text-sm text-neutral-600">
				{state.kind === "valid" && (
					<p>You'll join as a Member. Nothing changes until you choose Join.</p>
				)}
				{state.kind === "member" && (
					<p>
						You're already part of this workspace, so there's nothing to join.
					</p>
				)}
				{state.kind === "blocked" && (
					<p>
						Your focus session keeps you in your current workspace for now. Open
						this one when the session ends or has finished loading.
					</p>
				)}
				{state.kind === "invalid" && (
					<p>
						It may have expired or been replaced. Ask the person who invited you
						for a new link.
					</p>
				)}
				{state.kind === "error" && <p>Check your connection and try again.</p>}
			</div>
			<div className="mt-5 flex flex-wrap gap-2">
				{state.kind === "valid" && (
					<button
						type="button"
						onClick={() => void join()}
						disabled={joining}
						aria-busy={joining}
						className={buttonPrimaryClass}
					>
						{joining ? "Joining…" : "Join Workspace"}
					</button>
				)}
				{(state.kind === "member" || state.kind === "blocked") && (
					<button type="button" onClick={open} className={buttonPrimaryClass}>
						Open workspace
					</button>
				)}
				{state.kind === "error" && (
					<button type="button" onClick={retry} className={buttonPrimaryClass}>
						Try again
					</button>
				)}
				{(state.kind === "invalid" || state.kind === "error") && (
					<button
						type="button"
						onClick={() => navigate("/board", { replace: true })}
						className={buttonSecondaryClass}
					>
						Go to Camel
					</button>
				)}
			</div>
		</Shell>
	);
}
