import { useEffect, useMemo, useState } from "react";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import { api } from "./api";
import { BoardProvider, ContextPanel } from "./features/board";
import { FocusSessionProvider } from "./features/focus";
import { MyWorkCountProvider } from "./features/my-work";
import { ThemeProvider } from "./features/settings";
import { StarredProvider } from "./features/starred";
import {
	clearPendingInvite,
	InviteJoinPage,
	InviteSignedOutPage,
	PostAuthRedirect,
} from "./features/workspaces";
import AppLayout from "./layout/AppLayout";
import LandingPage from "./layout/LandingPage";
import ActivityPage from "./pages/ActivityPage";
import AuthPage from "./pages/AuthPage";
import BoardPage from "./pages/BoardPage";
import EmailGatePage from "./pages/EmailGatePage";
import PickUsernamePage from "./pages/PickUsernamePage";
import SettingsPage from "./pages/SettingsPage";
import LoadingCamel from "./shared/LoadingCamel";
import { PresenceProvider } from "./shared/PresenceContext";
import { ToastProvider } from "./shared/ToastContext";
import { useBuildReload } from "./shared/useBuildReload";
import { useWorkspace, WorkspaceProvider } from "./shared/WorkspaceContext";
import type { User } from "./types";

// Only show the loading UI if loading takes longer than this threshold.
// Prevents a flash of the camel on fast connections (< 200ms).
// Trade-off: blank screen for up to 200ms — acceptable for a CSR-only Vite SPA.
// Relies on full unmount/remount on each loading toggle; do not hoist this component.
const LOADING_DELAY_MS = 200;

function LoadingScreen() {
	const [visible, setVisible] = useState(false);

	useEffect(() => {
		const timer = setTimeout(() => setVisible(true), LOADING_DELAY_MS);
		return () => clearTimeout(timer);
	}, []);

	if (!visible) return null;

	return (
		<div className="flex min-h-screen flex-col items-center justify-center gap-2">
			<LoadingCamel size={200} />
			<p className="text-sm text-neutral-500">Loading...</p>
		</div>
	);
}

// Dashboard loads lazily so Recharts stays out of the initial bundle.
const router = createBrowserRouter([
	{ path: "/invite/:token", Component: InviteJoinPage },
	{
		path: "/",
		Component: AppLayout,
		HydrateFallback: LoadingScreen,
		children: [
			{ index: true, element: <PostAuthRedirect /> },
			{
				path: "board",
				Component: BoardPage,
				children: [{ path: "card/:cardId", Component: ContextPanel }],
			},
			{
				path: "my-work",
				lazy: async () => ({
					Component: (await import("./pages/MyWorkPage")).default,
				}),
			},
			{
				path: "dashboard",
				lazy: async () => ({
					Component: (await import("./pages/DashboardPage")).default,
				}),
			},
			{
				path: "team",
				lazy: async () => ({
					Component: (await import("./features/workload")).TeamPage,
				}),
			},
			{
				path: "inbox",
				lazy: async () => ({
					Component: (await import("./features/messages")).LegacyInboxRedirect,
				}),
			},
			{
				path: "messages/:cardId?",
				lazy: async () => ({
					Component: (await import("./features/messages")).MessagesPage,
				}),
			},
			{
				path: "projects",
				lazy: async () => ({
					Component: (await import("./features/tracker")).ProjectsPage,
				}),
			},
			{
				path: "projects/:projectId",
				lazy: async () => ({
					Component: (await import("./pages/TrackerProjectPage")).default,
				}),
			},
			{
				path: "tracker",
				lazy: async () => ({
					Component: (await import("./features/tracker")).TrackerIndexRedirect,
				}),
			},
			{
				// Legacy project URL; kept so old links and bookmarks still resolve.
				path: "tracker/p/:projectId",
				lazy: async () => ({
					Component: (await import("./features/tracker")).LegacyProjectRedirect,
				}),
			},
			{
				path: "tracker/:key",
				lazy: async () => ({
					Component: (await import("./features/tracker")).LegacyTaskRedirect,
				}),
			},
			{
				path: "agent",
				lazy: async () => ({
					Component: (await import("./pages/AgentPage")).default,
				}),
			},
			{
				path: "focus",
				lazy: async () => ({
					Component: (await import("./pages/FocusPage")).default,
				}),
			},
			{
				path: "chat",
				lazy: async () => ({
					Component: (await import("./pages/ChatPage")).default,
				}),
			},
			{
				path: "chat/:threadId",
				lazy: async () => ({
					Component: (await import("./pages/ChatPage")).default,
				}),
			},
			{
				path: "history",
				lazy: async () => ({
					Component: (await import("./features/agent")).HistoryPage,
				}),
			},
			{ path: "activity", Component: ActivityPage },
			{ path: "settings", Component: SettingsPage },
			{ path: "*", element: <PostAuthRedirect /> },
		],
	},
]);

function AuthenticatedApp() {
	const { workspacesReady } = useWorkspace();

	if (!workspacesReady) return <LoadingScreen />;

	return <RouterProvider router={router} />;
}

// Logged-out shell: marketing landing at "/", auth form at "/login" + "/signup".
// onAuth is stable (setUser), so the router is built once.
function UnauthenticatedApp({ onAuth }: { onAuth: (user: User) => void }) {
	const publicRouter = useMemo(
		() =>
			createBrowserRouter([
				{ path: "/", element: <LandingPage /> },
				{ path: "/invite/:token", element: <InviteSignedOutPage /> },
				{ path: "/login", element: <AuthPage onAuth={onAuth} /> },
				{
					path: "/signup",
					element: <AuthPage onAuth={onAuth} initialMode="register" />,
				},
				{ path: "*", element: <Navigate to="/" replace /> },
			]),
		[onAuth],
	);

	return <RouterProvider router={publicRouter} />;
}

export default function App() {
	const [user, setUser] = useState<User | null>(null);
	const [authChecked, setAuthChecked] = useState(false);
	const [oauthError, setOauthError] = useState<string | null>(null);

	useBuildReload();

	// Session check on first load.
	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		const oauthErr = params.get("oauth_error");
		if (params.has("oauth") || params.has("oauth_error")) {
			window.history.replaceState({}, "", window.location.pathname);
		}
		if (oauthErr) setOauthError(oauthErr);
		api
			.me()
			.then(({ user }) => setUser(user))
			.catch(() => setUser(null))
			.finally(() => setAuthChecked(true));
	}, []);

	if (!authChecked) return <LoadingScreen />;
	// OAuth failures must surface the auth form with the error visible — never
	// drop the user on the marketing page (see commit d78c1b0).
	if (!user && oauthError)
		return <AuthPage onAuth={setUser} oauthError={oauthError} />;
	if (!user) return <UnauthenticatedApp onAuth={setUser} />;
	if (user.needsUsername) return <PickUsernamePage onComplete={setUser} />;
	if (!user.emailVerified)
		return <EmailGatePage user={user} onComplete={setUser} />;

	return (
		<ToastProvider>
			<ThemeProvider key={user.id} userId={user.id}>
				<WorkspaceProvider
					user={user}
					onDisplayNameChange={(displayName) =>
						setUser((current) =>
							current?.id === user.id ? { ...current, displayName } : current,
						)
					}
					onSignedOut={() => {
						clearPendingInvite();
						setUser(null);
					}}
				>
					<PresenceProvider>
						<BoardProvider>
							<FocusSessionProvider>
								<MyWorkCountProvider>
									<StarredProvider>
										<AuthenticatedApp />
									</StarredProvider>
								</MyWorkCountProvider>
							</FocusSessionProvider>
						</BoardProvider>
					</PresenceProvider>
				</WorkspaceProvider>
			</ThemeProvider>
		</ToastProvider>
	);
}
