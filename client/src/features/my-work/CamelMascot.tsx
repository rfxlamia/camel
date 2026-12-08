/**
 * PLACEHOLDER Camel mascot for the sidebar nudge card (issue #236).
 *
 * To use the real art, replace the <svg> below with the final asset, e.g.
 * `<img src="/camel-nudge.webp" alt="Camel" className={className} />` with
 * the file in client/public/. Keep role/name "Camel" for tests and screen
 * readers; nothing else imports the drawing.
 */
export function CamelMascot({
	className = "h-12 w-12",
}: {
	className?: string;
}) {
	return (
		<svg
			viewBox="0 0 64 64"
			role="img"
			aria-label="Camel"
			className={className}
		>
			<circle cx="32" cy="32" r="30" className="fill-cat-butter-100" />
			{/* body and hump */}
			<path
				d="M10 58c0-10 6-17 14-17 3-6 8-8 12-5 3-2 7 0 9 4 5 1 9 7 9 18z"
				className="fill-cat-peach-200"
			/>
			{/* neck */}
			<path
				d="M38 44c-2-8-2-16 1-22h8c1 7 0 15-2 22z"
				className="fill-cat-peach-200"
			/>
			{/* head */}
			<ellipse cx="45" cy="19" rx="9" ry="7" className="fill-cat-peach-200" />
			<ellipse cx="51" cy="22" rx="5" ry="4" className="fill-cat-peach-500" />
			{/* ear */}
			<path d="M38 15l-2-6 6 3z" className="fill-cat-peach-500" />
			{/* eye and nostril */}
			<circle cx="43" cy="17" r="1.6" className="fill-neutral-900" />
			<circle cx="53" cy="21" r="0.9" className="fill-neutral-900" />
			{/* smile */}
			<path
				d="M48 25.5c1.5 1 3 1 4.5 0"
				fill="none"
				strokeWidth="1.2"
				strokeLinecap="round"
				className="stroke-neutral-900"
			/>
		</svg>
	);
}
