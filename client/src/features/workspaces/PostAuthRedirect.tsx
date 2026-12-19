import { Navigate, useLocation } from "react-router";
import { peekPendingInvite } from "./pendingInvite";

// Only these entry points mean "just finished signing in". A mistyped URL
// from a signed-in user must not jump to an invite.
const AUTH_ENTRY_PATHS = new Set(["/", "/login", "/signup"]);

/** Lands on a waiting invite after authentication, else on the board. */
export function PostAuthRedirect() {
	const { pathname } = useLocation();
	const pending = AUTH_ENTRY_PATHS.has(pathname) ? peekPendingInvite() : null;
	return <Navigate to={pending ? `/invite/${pending}` : "/board"} replace />;
}
