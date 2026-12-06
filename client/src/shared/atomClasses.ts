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
