/** Brand atom class strings (creative-brief "Atoms"). Compose, don't copy. */

/** Input shell. Always combine with exactly one of inputOkClass / inputErrClass. */
export const inputBaseClass =
	"rounded-md border bg-white text-ink placeholder:text-neutral-600 focus:outline-none disabled:cursor-not-allowed disabled:border-neutral-200 disabled:bg-neutral-100 disabled:text-neutral-500";

export const inputOkClass =
	"border-neutral-500 hover:border-neutral-600 focus:border-primary-600 focus:shadow-[0_0_0_4px_oklch(55%_0.171_290_/_0.18)]";

export const inputErrClass =
	"border-error-500 focus:shadow-[0_0_0_4px_oklch(55%_0.14_25_/_0.15)]";

/** Status chip shape; colors are supplied by the site. */
export const tagClass =
	"inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";

/** Standalone link (underline on hover only). */
export const linkClass =
	"font-semibold text-primary-600 hover:text-primary-700 hover:underline underline-offset-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600";

/** Link inside running prose: permanently underlined (WCAG 1.4.1). */
export const proseLinkClass =
	"font-semibold text-primary-600 hover:text-primary-700 underline underline-offset-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600";

/** Primary button: ink pill, lifts on hover (brief "Button — Primary"). */
export const buttonPrimaryClass =
	"inline-flex items-center justify-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white shadow-sm transition-[background-color,box-shadow,translate] hover:-translate-y-px hover:bg-neutral-900 hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:translate-y-0 disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none";

/** Secondary button: white pill, neutral-200 border, ink text (brief "Button — Secondary"). */
export const buttonSecondaryClass =
	"inline-flex items-center justify-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3.5 py-1.5 text-sm font-semibold text-ink shadow-sm transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none";

/** Ghost button: transparent pill, primary-700 text, primary-100 hover (brief "Button — Ghost"). */
export const buttonGhostClass =
	"inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-primary-700 transition-colors hover:bg-primary-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:text-neutral-500 disabled:hover:bg-transparent";

/** Sidebar section label on canvas (brief `xs` token: 10px / 700 / uppercase / +0.08em). */
export const sidebarSectionLabelClass =
	"text-[10px] font-bold uppercase tracking-[0.08em] text-neutral-600";
