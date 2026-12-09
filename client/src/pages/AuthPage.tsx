import { ArrowRight, AtSign, Eye, EyeOff, Lock, User } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { ApiError, api } from "../api";
import { AuthShowcase } from "../features/auth";
import {
	inputBaseClass,
	inputErrClass,
	inputOkClass,
	linkClass,
} from "../shared/atomClasses";
import type { User as AuthUser } from "../types";

interface Props {
	onAuth: (user: AuthUser) => void;
	oauthError?: string | null;
	initialMode?: "login" | "register";
}

// Input wrapper: leading icon + token-driven field. Error state mirrors the
// brief's Input/Error spec (error-500 border + 4px error halo on focus).
const fieldBase = `w-full py-2.5 pl-10 pr-3 text-base transition-shadow ${inputBaseClass}`;

export default function AuthPage({
	onAuth,
	oauthError,
	initialMode = "login",
}: Props) {
	const [username, setUsername] = useState("");
	const [displayName, setDisplayName] = useState("");
	const [password, setPassword] = useState("");
	const [showPassword, setShowPassword] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const passwordId = useId();

	const isLogin = initialMode === "login";

	const submit = async (e: FormEvent) => {
		e.preventDefault();
		if (busy) return;
		setError(null);
		setBusy(true);
		try {
			const { user } = isLogin
				? await api.login(username.trim(), password)
				: await api.register(username.trim(), password, displayName.trim());
			onAuth(user);
		} catch (err) {
			setError(
				err instanceof ApiError
					? err.message
					: "Couldn't reach the server. Check your connection and try again.",
			);
		} finally {
			setBusy(false);
		}
	};

	return (
		<div data-app-ui className="grid min-h-screen lg:grid-cols-2">
			<AuthShowcase />

			{/* ── Form ─────────────────────────────────────────────────── */}
			<main className="relative flex items-center justify-center bg-neutral-100 px-5 py-12">
				<div
					className="auth-enter w-full max-w-sm"
					style={{ animationDelay: "80ms" }}
				>
					{/* Mobile wordmark (showcase is hidden < lg) */}
					<a
						href="/"
						className="mb-8 flex items-center gap-2 lg:hidden"
						aria-label="Camel, back to home"
					>
						<img src="/logo.png" alt="" className="h-7 w-7" />
						<span className="text-md font-bold tracking-tight text-primary-900">
							Camel
						</span>
					</a>

					<h1 className="text-xl font-bold tracking-tight text-neutral-900">
						{isLogin ? "Welcome back" : "Create your account"}
					</h1>
					<p className="mt-2 text-base text-neutral-600">
						{isLogin
							? "Sign in to open your workspace."
							: "Join your team's board in a few seconds."}
					</p>

					{/* Segmented mode toggle */}
					<nav
						className="relative mt-7 grid grid-cols-2 rounded-lg border border-neutral-200 bg-neutral-100 p-1"
						aria-label="Sign in or create an account"
					>
						<span
							className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-md bg-white shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
								isLogin ? "translate-x-0" : "translate-x-full"
							}`}
							aria-hidden
						/>
						<a
							href="/login"
							aria-current={isLogin ? "page" : undefined}
							className={`relative z-10 grid min-h-11 place-items-center rounded-md text-sm font-semibold transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${
								isLogin ? "text-primary-800" : "text-neutral-600"
							}`}
						>
							Sign in
						</a>
						<a
							href="/signup"
							aria-current={!isLogin ? "page" : undefined}
							className={`relative z-10 grid min-h-11 place-items-center rounded-md text-sm font-semibold transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${
								!isLogin ? "text-primary-800" : "text-neutral-600"
							}`}
						>
							Create account
						</a>
					</nav>

					<form onSubmit={(e) => void submit(e)} className="mt-6 space-y-4">
						<label className="block">
							<span className="text-sm font-medium text-neutral-700">
								Username
							</span>
							<div className="relative mt-1.5">
								<AtSign
									className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
									aria-hidden
								/>
								<input
									className={`${fieldBase} ${error ? inputErrClass : inputOkClass}`}
									value={username}
									onChange={(e) => setUsername(e.target.value)}
									placeholder="Username"
									autoComplete="username"
									autoFocus
									required
								/>
							</div>
						</label>

						{!isLogin && (
							<label className="block">
								<span className="text-sm font-medium text-neutral-700">
									Display name{" "}
									<span className="font-normal text-neutral-600">
										(optional)
									</span>
								</span>
								<div className="relative mt-1.5">
									<User
										className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
										aria-hidden
									/>
									<input
										className={`${fieldBase} ${inputOkClass}`}
										value={displayName}
										onChange={(e) => setDisplayName(e.target.value)}
										placeholder="How teammates see you"
										autoComplete="name"
									/>
								</div>
							</label>
						)}

						<div>
							<label
								htmlFor={passwordId}
								className="text-sm font-medium text-neutral-700"
							>
								Password
							</label>
							<div className="relative mt-1.5">
								<Lock
									className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
									aria-hidden
								/>
								<input
									id={passwordId}
									type={showPassword ? "text" : "password"}
									className={`${fieldBase} !pr-12 ${error ? inputErrClass : inputOkClass}`}
									value={password}
									onChange={(e) => setPassword(e.target.value)}
									placeholder={isLogin ? "Password" : "At least 8 characters"}
									autoComplete={isLogin ? "current-password" : "new-password"}
									required
								/>
								<button
									type="button"
									onClick={() => setShowPassword((v) => !v)}
									className="absolute right-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded text-neutral-600 hover:text-neutral-800 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600"
									aria-label={showPassword ? "Hide password" : "Show password"}
								>
									{showPassword ? (
										<EyeOff className="h-4 w-4" aria-hidden />
									) : (
										<Eye className="h-4 w-4" aria-hidden />
									)}
								</button>
							</div>
						</div>

						{error && (
							<p role="alert" className="text-sm font-medium text-error-900">
								{error}
							</p>
						)}

						<button
							type="submit"
							disabled={busy}
							className="group flex w-full items-center justify-center gap-2 bg-ink px-3 py-2.5 text-base text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed"
						>
							{busy ? "One moment…" : isLogin ? "Sign in" : "Create account"}
							{!busy && (
								<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
							)}
						</button>
					</form>

					{oauthError && (
						<p role="alert" className="mt-3 text-sm font-medium text-error-900">
							Login cancelled. Try again.
						</p>
					)}

					<div className="mt-7 flex items-center gap-3">
						<div className="h-px flex-1 bg-neutral-200" />
						<span className="text-sm text-neutral-600">or continue with</span>
						<div className="h-px flex-1 bg-neutral-200" />
					</div>

					<div className="mt-5 grid grid-cols-2 gap-3">
						<button
							type="button"
							onClick={() => api.startOAuth("google")}
							className="flex min-h-11 items-center justify-center gap-2 rounded-full border border-neutral-300 bg-white px-3 py-2.5 text-sm font-medium text-neutral-800 shadow-sm transition-colors hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
							aria-label="Sign in with Google"
						>
							<svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
								<path
									d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
									fill="#4285F4"
								/>
								<path
									d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
									fill="#34A853"
								/>
								<path
									d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
									fill="#FBBC05"
								/>
								<path
									d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
									fill="#EA4335"
								/>
							</svg>
							Google
						</button>
						<button
							type="button"
							onClick={() => api.startOAuth("github")}
							className="flex min-h-11 items-center justify-center gap-2 rounded-full border border-neutral-300 bg-white px-3 py-2.5 text-sm font-medium text-neutral-800 shadow-sm transition-colors hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
							aria-label="Sign in with GitHub"
						>
							<svg
								className="h-4 w-4"
								viewBox="0 0 24 24"
								fill="#181717"
								aria-hidden="true"
							>
								<path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z" />
							</svg>
							GitHub
						</button>
					</div>

					<p className="mt-6 text-center text-sm text-neutral-600">
						{isLogin ? "New to Camel? " : "Already have an account? "}
						<a
							href={isLogin ? "/signup" : "/login"}
							className={`inline-flex min-h-11 items-center ${linkClass}`}
						>
							{isLogin ? "Create an account" : "Sign in"}
						</a>
					</p>
				</div>
			</main>
		</div>
	);
}
