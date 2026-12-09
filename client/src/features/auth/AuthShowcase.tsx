import { Check, GitBranch } from "lucide-react";

export function AuthShowcase() {
	return (
		<aside className="auth-showcase relative hidden flex-col justify-between overflow-hidden p-12 text-primary-100 lg:flex">
			<div
				className="board-canvas absolute inset-0 opacity-[0.07]"
				aria-hidden
			/>

			{/* Wordmark → home */}
			<a
				href="/"
				className="auth-enter relative flex items-center gap-2.5 self-start rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-400"
				style={{ animationDelay: "40ms" }}
				aria-label="Camel, back to home"
			>
				<img src="/logo.png" alt="" className="h-8 w-8" />
				<span className="text-md font-bold tracking-tight text-white">
					Camel
				</span>
			</a>

			{/* Center: headline + a crisp static product visual */}
			<div className="relative max-w-md">
				<h2
					className="auth-enter text-2xl font-bold leading-[1.12] tracking-tight text-white"
					style={{ animationDelay: "120ms" }}
				>
					The board that moves the work forward,{" "}
					<span className="text-accent-400">calmly.</span>
				</h2>
				<p
					className="auth-enter mt-4 text-base leading-relaxed text-primary-200"
					style={{ animationDelay: "200ms" }}
				>
					Keep a steady pace with work-in-progress limits, live flow metrics,
					and real-time presence.
				</p>

				{/* Static mini-board: a "look how organized this is" demo. */}
				<div
					className="auth-enter mt-9 rounded-xl border border-primary-700 bg-primary-800/50 p-4 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.7)] backdrop-blur-sm"
					style={{ animationDelay: "300ms" }}
					aria-hidden
				>
					<div className="grid grid-cols-3 gap-2.5">
						{[
							{ label: "To do", cards: 2, tone: "bg-primary-600" },
							{ label: "Doing", cards: 1, tone: "bg-accent-500" },
							{ label: "Done", cards: 2, tone: "bg-success-500" },
						].map((col) => (
							<div key={col.label}>
								<div className="mb-2 flex items-center justify-between">
									<span className="text-[10px] font-semibold uppercase tracking-wide text-primary-300">
										{col.label}
									</span>
									<span className={`h-1.5 w-1.5 rounded-full ${col.tone}`} />
								</div>
								<div className="space-y-1.5">
									{Array.from({ length: col.cards }).map((_, i) => (
										<div
											key={`${col.label}-${i}`}
											className="rounded-md border border-primary-700 bg-primary-900/70 px-2 py-1.5"
										>
											<div className="h-1.5 w-full rounded-full bg-primary-700" />
											<div className="mt-1.5 h-1.5 w-2/3 rounded-full bg-primary-700/60" />
										</div>
									))}
								</div>
							</div>
						))}
					</div>
				</div>
			</div>

			<div
				className="auth-enter relative flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-primary-200"
				style={{ animationDelay: "380ms" }}
			>
				<span className="inline-flex items-center gap-2">
					<span
						className="inline-flex h-2 w-2 rounded-full bg-success-500"
						aria-hidden
					/>
					Real-time presence
				</span>
				<span className="inline-flex items-center gap-1.5">
					<GitBranch className="h-3.5 w-3.5" /> GitHub-friendly
				</span>
				<span className="inline-flex items-center gap-1.5">
					<Check className="h-3.5 w-3.5" /> Free to self-host
				</span>
			</div>
		</aside>
	);
}
