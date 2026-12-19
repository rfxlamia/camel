import { useEffect } from "react";
import { useParams } from "react-router";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { savePendingInvite } from "./pendingInvite";

/** Logged-out landing for an invite link. Shows no workspace details. */
export function InviteSignedOutPage() {
	const { token } = useParams();
	useEffect(() => {
		if (token) savePendingInvite(token);
	}, [token]);

	return (
		<div className="flex min-h-screen items-center justify-center bg-neutral-100 p-4">
			<div className="w-full max-w-sm">
				<div className="mb-6 flex items-baseline justify-center gap-2">
					<img src="/logo.png" alt="" className="inline-block h-6 w-6" />
					<span className="text-lg font-semibold text-primary-900">Camel</span>
				</div>
				<main className="rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
					<h1 className="text-md font-semibold text-neutral-900">
						You've been invited to a Camel workspace
					</h1>
					<p className="mt-2 text-sm text-neutral-600">
						Sign in or create an account to review the invite and choose whether
						to join.
					</p>
					<div className="mt-5 flex flex-wrap gap-2">
						<a href="/login" className={buttonPrimaryClass}>
							Sign in
						</a>
						<a href="/signup" className={buttonSecondaryClass}>
							Create account
						</a>
					</div>
				</main>
			</div>
		</div>
	);
}
