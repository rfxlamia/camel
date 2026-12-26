/** Brand atom class strings (creative-brief "Atoms"). Compose, don't copy. */

/** Status chip shape; colors are supplied by the site. */
export const tagClass =
	"inline-flex items-center rounded-pill px-2.5 py-1 text-xs font-semibold";

/** Standalone link (underline on hover only). */
export const linkClass =
	"font-semibold text-link hover:text-link-hover hover:underline underline-offset-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** Link inside running prose: permanently underlined (WCAG 1.4.1). */
export const proseLinkClass =
	"font-semibold text-link hover:text-link-hover underline underline-offset-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** Primary button: ink pill, lifts on hover (brief "Button — Primary"). */
export const buttonPrimaryClass =
	"inline-flex items-center justify-center gap-1.5 rounded-pill bg-action px-4 py-2 text-sm font-semibold text-on-action shadow-sm transition-[background-color,box-shadow,translate] hover:-translate-y-px hover:bg-action-hover hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:translate-y-0 disabled:bg-subtle disabled:text-disabled disabled:shadow-none";

/** Secondary button: white pill, neutral-200 border, ink text (brief "Button — Secondary"). */
export const buttonSecondaryClass =
	"inline-flex items-center justify-center gap-1.5 rounded-pill border border-line bg-secondary px-3.5 py-1.5 text-sm font-semibold text-content shadow-sm transition-colors hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:bg-subtle disabled:text-disabled disabled:shadow-none";

/** Destructive button: red pill, white text (brief "Button — Error"). */
export const buttonDestructiveClass =
	"inline-flex items-center justify-center gap-1.5 rounded-pill bg-error-500 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-[background-color,box-shadow,translate] hover:-translate-y-px hover:bg-error-900 hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** Ghost button: transparent pill, primary-700 text, primary-100 hover (brief "Button — Ghost"). */
export const buttonGhostClass =
	"inline-flex items-center justify-center gap-1.5 rounded-pill px-3 py-1.5 text-sm font-semibold text-link-hover transition-colors hover:bg-selected focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:text-disabled disabled:hover:bg-transparent";

/** Sidebar section label on canvas (brief `xs` token: 12px / 700 / uppercase / +0.08em). */
export const sidebarSectionLabelClass =
	"text-xs font-bold uppercase tracking-[0.08em] text-muted";
