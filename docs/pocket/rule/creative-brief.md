# Creative Brief — Camel

## Brand Persona
- **Character:** All-in-one workspace — docs, tasks, and kanban board in one place, for small-to-midsize teams (tech & non-tech)
- **Personality:** Calm, Organized, Flexible, Trustworthy, **Playful**
- **Tone of Voice:** Neutral-friendly — clear, warm, plain language. Casual-lite only in empty, success, and celebration moments.
- **Emotional Goal:** All work (docs, tasks, board) lives in one place — no other apps needed — and the user stays in control and calm as scope grows. Work should feel light.

> **Refine history:**
> 1. Pivoted from "kanban + GitHub issue, micro-team" to "unified workspace" after the first 1,000 beta users signaled demand for broader Notion+Trello-style scope (copy only; visuals unchanged).
> 2. **2026-12-06 — Playful refine.** Added *Playful* to the persona, using a playful pastel kanban dashboard (user-supplied screenshots) as the visual reference. Visual references changed from Notion/Linear to that reference style. Changed color, shape/depth, typography, and copy. **Conflict resolution:** Playful wins on *surface* (chroma, radius, depth, category color, illustration). Calm/Trust wins on *structure* (near-black ink CTA, neutral body text, plain error copy). Tiebreaker = emotional goal "in control and calm". Do not import the reference's product language (sprint, pts, capacity); copy must stay feature-accurate.

## Design Tokens
- **Font:** Plus Jakarta Sans (400 / 500 / 600 / 700 / 800 loaded). **Weight scale is shifted +100 for legibility** (2026-12-11): `font-normal` = 500, `font-medium` = 600, `font-semibold` = 700, `font-bold` / `font-extrabold` = 800. Body text no longer uses forced grayscale smoothing (`antialiased` removed). Weights below are the rendered values. Replaces Work Sans. Geometric-friendly instead of the full Rounded Sans the semantic map lists for Playful, because Calm/Trust governs structure.
- **Base radius:** 12px. Scale: `sm` 8px (chips inside cards) · `md` 12px (inputs, base) · `lg` 18px (cards) · `xl` 24px (panels, hero) · `pill` 9999px (buttons, tags)
- **Modular scale:** 1.25 (Major Third), unchanged
- **Primary chroma:** 0.18 (Playful band 0.16–0.26, low end for Calm)
- **Visual references:** a playful pastel kanban dashboard (board, timeline, team, inbox screenshots supplied by the user)

### Surfaces
Code: `client/src/index.css` — `@theme` tokens + `@utility bg-canvas` / `bg-hero`. Primary CTA fill is `bg-ink` (= neutral-950).

| Token | Value | Rule |
|---|---|---|
| `canvas` (`bg-canvas`) | `linear-gradient(135deg, oklch(95% 0.03 50) 0%, oklch(94% 0.03 300) 100%)` | App frame only: visible behind the desktop sidebar (transparent, no dividers) and as a 12px border around the content panel. Pages never sit directly on it. Text on it must be neutral-600 or darker (≥4.60:1 across the whole gradient); sidebar hover/track fills use `neutral-900/5`. |
| `surface` | `#fff` (opaque) | Cards, panels, inputs, popovers. Text-bearing surfaces are always opaque; no glass/alpha behind text. The content panel (header + page) is `bg-white`, `radius-xl`, `shadow-md`, inset `my-3 mr-3` on md+; full-bleed white below md. |
| `hero` (`bg-hero`) | `linear-gradient(135deg, primary-600 0%, primary-700 100%)` | One highlight card per view (stat/progress). White text ≥5.19:1. |

### Shadows (tinted with ink hue 285)
| Token | Value | Use |
|---|---|---|
| `shadow-sm` | `0 1px 2px oklch(22% 0.025 285 / 0.06), 0 1px 3px oklch(22% 0.025 285 / 0.08)` | buttons, small chips |
| `shadow-md` | `0 2px 4px oklch(22% 0.025 285 / 0.05), 0 8px 20px oklch(22% 0.025 285 / 0.08)` | cards, button hover, search bar |
| `shadow-lg` | `0 4px 8px oklch(22% 0.025 285 / 0.06), 0 20px 40px oklch(22% 0.025 285 / 0.12)` | panels, popovers, modals |
| `shadow-glow` | `0 12px 32px oklch(55% 0.171 290 / 0.35)` | hero card only |
| `ring` (focus) | `0 0 0 2px #fff, 0 0 0 4px primary-600` | every focusable atom |

---

## Color System (OKLCH)

### Primary — Violet (H=290°, C=0.18)
Brand color for links, focus rings, selection, and the hero card. **Not** the main CTA fill; that is `ink`.

| Token | OKLCH | Hex | vs White | vs Ink | Use |
|---|---|---|---|---|---|
| primary-100 | `oklch(97.0% 0.015 290)` | `#f5f4ff` | 1.09:1 | 15.89:1 | selection bg, ghost hover |
| primary-200 | `oklch(92.0% 0.041 290)` | `#e3e1ff` | 1.28:1 | 13.61:1 | subtle tint |
| primary-300 | `oklch(84.0% 0.077 290)` | `#c9c3fa` | 1.66:1 | 10.46:1 | decor |
| primary-400 | `oklch(74.0% 0.143 290)` | `#aa9afe` | 2.40:1 | 7.24:1 | decor |
| primary-500 | `oklch(64.0% 0.180 290)` | `#8d73f0` | 3.58:1 | 4.85:1 | large text / decor only |
| primary-600 | `oklch(55.0% 0.171 290)` | `#7359cc` | 5.19:1 | 3.35:1 | link, focus ring, hero light stop |
| primary-700 | `oklch(46.0% 0.153 290)` | `#5a42a6` | 7.59:1 | 2.29:1 | link hover, ghost text, hero dark stop |
| primary-800 | `oklch(37.0% 0.126 290)` | `#412e7c` | 10.96:1 | 1.58:1 |  |
| primary-900 | `oklch(28.0% 0.099 290)` | `#2a1c55` | 15.06:1 | 1.15:1 |  |

### Accent — Peach (H=40°, C=0.14)
| Token | OKLCH | Hex | vs White | vs Ink | Use |
|---|---|---|---|---|---|
| accent-100 | `oklch(97.0% 0.015 40)` | `#fff2ee` | 1.10:1 | 15.87:1 | warm tint |
| accent-200 | `oklch(92.0% 0.033 40)` | `#f9ded4` | 1.28:1 | 13.59:1 |  |
| accent-300 | `oklch(84.0% 0.091 40)` | `#ffb79e` | 1.68:1 | 10.33:1 |  |
| accent-400 | `oklch(74.0% 0.119 40)` | `#ea9070` | 2.41:1 | 7.22:1 |  |
| accent-500 | `oklch(64.0% 0.140 40)` | `#d26b46` | 3.56:1 | 4.88:1 | decor, project dot |
| accent-600 | `oklch(55.0% 0.133 40)` | `#b0522f` | 5.14:1 | 3.38:1 | warm solid (white text) |
| accent-700 | `oklch(46.0% 0.119 40)` | `#8d3c1d` | 7.52:1 | 2.31:1 | text on accent-100 |
| accent-800 | `oklch(37.0% 0.098 40)` | `#692911` | 10.87:1 | 1.60:1 |  |
| accent-900 | `oklch(28.0% 0.077 40)` | `#471806` | 14.98:1 | 1.16:1 |  |

### Neutrals — Lavender-grey (H=285°) · 950 = ink
| Token | OKLCH | Hex | vs White | vs Ink | Use |
|---|---|---|---|---|---|
| neutral-50 | `oklch(98.5% 0.004 285)` | `#fafafd` | 1.04:1 | 16.63:1 | state-grid / subtle surface |
| neutral-100 | `oklch(97.0% 0.004 285)` | `#f5f5f8` | 1.09:1 | 15.92:1 | surface, disabled bg |
| neutral-200 | `oklch(92.0% 0.006 285)` | `#e4e4e8` | 1.27:1 | 13.70:1 | divider, card border |
| neutral-300 | `oklch(84.0% 0.009 285)` | `#cacad0` | 1.64:1 | 10.62:1 | decorative divider |
| neutral-400 | `oklch(74.0% 0.012 285)` | `#aaaab2` | 2.31:1 | 7.52:1 | decor only |
| neutral-500 | `oklch(64.0% 0.014 285)` | `#8b8b95` | 3.37:1 | 5.15:1 | input border, disabled text |
| neutral-600 | `oklch(52.0% 0.013 285)` | `#686870` | 5.52:1 | 3.15:1 | secondary text, placeholder (adjusted L 0.55→0.52) |
| neutral-700 | `oklch(46.0% 0.012 285)` | `#57575f` | 7.14:1 | 2.43:1 | labels, sidebar text on canvas |
| neutral-800 | `oklch(37.0% 0.010 285)` | `#3f3f45` | 10.45:1 | 1.66:1 |  |
| neutral-900 | `oklch(28.0% 0.008 285)` | `#28282d` | 14.61:1 | 1.19:1 | Primary CTA hover |
| neutral-950 | `oklch(22.0% 0.025 285)` | `#191926` | 17.37:1 | 1.00:1 | **ink** — Primary CTA, headings, body |

### Semantic Colors
Token convention: `100` = bg tint, `500` = solid, `900` = text-on-tint.

| Role | 100 (tint) | 500 (solid) | 900 (text) | White on 500 | 900 on 100 |
|---|---|---|---|---|---|
| success | `oklch(95.0% 0.040 150)` | `oklch(55.0% 0.140 150)` | `oklch(38.0% 0.100 150)` | 4.55:1 | 8.39:1 |
| warning | `oklch(95.0% 0.040 80)` | `oklch(55.0% 0.110 80)` | `oklch(38.0% 0.070 80)` | 4.92:1 | 8.71:1 |
| error | `oklch(95.0% 0.020 25)` | `oklch(55.0% 0.140 25)` | `oklch(38.0% 0.100 25)` | 5.20:1 | 9.02:1 |
| info | `oklch(95.0% 0.020 245)` | `oklch(55.0% 0.130 245)` | `oklch(38.0% 0.090 245)` | 4.81:1 | 8.62:1 |

### Category Pastels (labels, columns, project colors)
Token names: `cat-{name}-{stop}` (e.g. `bg-cat-sky-200 text-cat-sky-700`). The `cat-` prefix avoids collision with Tailwind's built-in `sky` and `rose` palettes.

Dot rule: a `-500` dot may sit only on white or canvas (≥3:1). On a tinted surface (`-100`/`-200`), use the `-700` color for icons and dots instead (the 500 dot drops to ~2.2–2.7:1 there).

| Category | 100 (column surface) | 200 (tag bg) | 500 (dot) | 700 (tag text / icon on tint) | 700 on 200 | 700 on 100 | 500 vs white |
|---|---|---|---|---|---|---|---|
| lavender | `oklch(95.0% 0.025 290)` | `oklch(90.0% 0.050 290)` | `oklch(68.0% 0.150 290)` | `oklch(45.0% 0.120 290)` | 5.72:1 | 6.70:1 | 3.02:1 |
| sky | `oklch(95.0% 0.025 240)` | `oklch(90.0% 0.050 240)` | `oklch(66.0% 0.150 240)` | `oklch(45.0% 0.100 240)` | 5.49:1 | 6.37:1 | 3.06:1 |
| butter | `oklch(95.0% 0.035 90)` | `oklch(90.0% 0.060 90)` | `oklch(67.0% 0.130 90)` | `oklch(45.0% 0.090 90)` | 5.54:1 | 6.46:1 | 3.01:1 |
| mint | `oklch(95.0% 0.035 165)` | `oklch(90.0% 0.060 165)` | `oklch(65.0% 0.130 165)` | `oklch(45.0% 0.090 165)` | 5.39:1 | 6.21:1 | 3.04:1 |
| peach | `oklch(95.0% 0.025 40)` | `oklch(90.0% 0.050 40)` | `oklch(68.0% 0.150 40)` | `oklch(45.0% 0.120 40)` | 5.74:1 | 6.74:1 | 3.05:1 |
| rose | `oklch(95.0% 0.025 355)` | `oklch(90.0% 0.050 355)` | `oklch(68.0% 0.150 355)` | `oklch(45.0% 0.120 355)` | 5.79:1 | 6.81:1 | 3.11:1 |

### Validated Pairs (authority for legal combinations)
Non-text pairs (focus ring, borders, dots, disabled) need ≥3:1. Text pairs need ≥4.5:1. Any combination not listed here must be computed before use.

| Pair | Ratio | Result |
|---|---|---|
| White on ink (Primary CTA) | 17.37:1 | ✅ AAA |
| White on neutral-900 (CTA hover) | 14.61:1 | ✅ AAA |
| Ink on white (body) | 17.37:1 | ✅ AAA |
| Ink on canvas peach end | 14.88:1 | ✅ AAA |
| Ink on canvas violet end | 14.47:1 | ✅ AAA |
| neutral-600 on white (secondary text, placeholder) | 5.52:1 | ✅ AA |
| neutral-600 on neutral-100 | 5.06:1 | ✅ AA |
| neutral-600 on canvas violet end | 4.60:1 | ✅ AA |
| neutral-700 on canvas | 5.95:1 | ✅ AA |
| primary-600 on white (link) | 5.19:1 | ✅ AA |
| primary-700 on white (link hover, ghost) | 7.59:1 | ✅ AAA |
| primary-700 on primary-100 (ghost hover, selection) | 6.94:1 | ✅ AA |
| White on primary-600 (hero light stop) | 5.19:1 | ✅ AA |
| White on primary-700 (hero dark stop) | 7.59:1 | ✅ AAA |
| Focus ring primary-600 vs white | 5.19:1 | ✅ AA |
| Focus ring primary-600 vs canvas violet | 4.32:1 | ✅ UI/large (≥3) |
| Focus ring primary-600 vs canvas peach | 4.44:1 | ✅ UI/large (≥3) |
| Input border neutral-500 vs white | 3.37:1 | ✅ UI/large (≥3) |
| Disabled neutral-500 on neutral-100 | 3.09:1 | ✅ UI/large (≥3) |
| White on accent-600 (warm solid) | 5.14:1 | ✅ AA |
| accent-700 on accent-100 | 6.86:1 | ✅ AA |
| White on success-500 | 4.55:1 | ✅ AA |
| success-900 on success-100 | 8.39:1 | ✅ AAA |
| success-500 on white (helper text) | 4.55:1 | ✅ AA |
| White on warning-500 | 4.92:1 | ✅ AA |
| warning-900 on warning-100 | 8.71:1 | ✅ AAA |
| warning-500 on white (helper text) | 4.92:1 | ✅ AA |
| White on error-500 | 5.20:1 | ✅ AA |
| error-900 on error-100 | 9.02:1 | ✅ AAA |
| error-500 on white (helper text) | 5.20:1 | ✅ AA |
| White on info-500 | 4.81:1 | ✅ AA |
| info-900 on info-100 | 8.62:1 | ✅ AAA |
| info-500 on white (helper text) | 4.81:1 | ✅ AA |
| lavender-700 on lavender-200 (tag) | 5.72:1 | ✅ AA |
| lavender-700 on lavender-100 (column header) | 6.70:1 | ✅ AA |
| lavender-500 dot vs white (UI) | 3.02:1 | ✅ UI/large (≥3) |
| sky-700 on sky-200 (tag) | 5.49:1 | ✅ AA |
| sky-700 on sky-100 (column header) | 6.37:1 | ✅ AA |
| sky-500 dot vs white (UI) | 3.06:1 | ✅ UI/large (≥3) |
| butter-700 on butter-200 (tag) | 5.54:1 | ✅ AA |
| butter-700 on butter-100 (column header) | 6.46:1 | ✅ AA |
| butter-500 dot vs white (UI) | 3.01:1 | ✅ UI/large (≥3) |
| mint-700 on mint-200 (tag) | 5.39:1 | ✅ AA |
| mint-700 on mint-100 (column header) | 6.21:1 | ✅ AA |
| mint-500 dot vs white (UI) | 3.04:1 | ✅ UI/large (≥3) |
| peach-700 on peach-200 (tag) | 5.74:1 | ✅ AA |
| peach-700 on peach-100 (column header) | 6.74:1 | ✅ AA |
| peach-500 dot vs white (UI) | 3.05:1 | ✅ UI/large (≥3) |
| rose-700 on rose-200 (tag) | 5.79:1 | ✅ AA |
| rose-700 on rose-100 (column header) | 6.81:1 | ✅ AA |
| rose-500 dot vs white (UI) | 3.11:1 | ✅ UI/large (≥3) |

---

## Typography Scale

**Font:** Plus Jakarta Sans | **Base:** 16px (1rem) | **Ratio:** 1.25 (Major Third) from base up; xs and sm sit at the 12px / 14px readability floor (#253). Tokens are in rem so text follows the browser font size.

| Name | Size | Line-height | Weight | Use |
|---|---|---|---|---|
| xs | 12px (0.75rem) | 1.5 | 800, uppercase, +0.08em | section labels ("PROJECTS") |
| sm | 14px (0.875rem) | 1.5 | 600 | meta, captions, labels |
| **base** | 16px | 1.5 | 500 | body text |
| md | 20px | 1.3 | 700 | card titles, subheadings |
| lg | 25px | 1.3 | 800 | section headings, column titles |
| xl | 31px | 1.2 | 800 | page headings |
| 2xl | 39px | 1.2 | 800, −0.02em | page title / hero |
| 3xl | 49px | 1.2 | 800, −0.03em | big stat numbers |

---

## Atoms

### Button — Primary (ink)
Radius: pill. Font 700 14px. Padding 11px 18px.

| State | Background | Text | Border | Shadow | Cursor | Focus ring |
|---|---|---|---|---|---|---|
| Default | `oklch(22.0% 0.025 285)` — ink | white | none | shadow-sm | pointer | — |
| Hover | `oklch(28.0% 0.008 285)` — neutral-900, translateY(−1px) | white | none | shadow-md | pointer | — |
| Focus | ink | white | none | shadow-sm | pointer | ring (2px white + 2px primary-600) |
| Disabled | `oklch(97.0% 0.004 285)` — neutral-100 | `oklch(64.0% 0.014 285)` — neutral-500 | none | none | not-allowed | — |
| Error (destructive) | `oklch(55.0% 0.140 25)` — error-500 | white | none | shadow-sm | pointer | — |

Contrast: Default 17.37:1 ✅ AAA · Hover 14.61:1 ✅ AAA · Disabled 3.09:1 (≥3 target) · Error 5.20:1 ✅ AA

### Button — Secondary
Radius: pill. Same type and padding as Primary.

| State | Background | Text | Border | Shadow | Cursor | Focus ring |
|---|---|---|---|---|---|---|
| Default | white | ink | `1px solid neutral-200` | shadow-sm | pointer | — |
| Hover | neutral-100 | ink | `1px solid neutral-200` | shadow-sm | pointer | — |
| Focus | white | ink | `1px solid neutral-200` | shadow-sm | pointer | ring |
| Disabled | neutral-100 | neutral-500 | `1px solid neutral-200` | none | not-allowed | — |
| Error | error-100 | error-900 | `1px solid error-500` | shadow-sm | pointer | — |

Contrast: Default 17.37:1 ✅ AAA · Hover 15.92:1 ✅ AAA · Error see validated pairs (error-900 on error-100) ✅ AAA

### Button — Ghost
Radius: pill. Same type and padding as Primary.

| State | Background | Text | Border | Shadow | Cursor | Focus ring |
|---|---|---|---|---|---|---|
| Default | transparent | primary-700 | none | none | pointer | — |
| Hover | primary-100 | primary-700 | none | none | pointer | — |
| Focus | transparent | primary-700 | none | none | pointer | ring |
| Disabled | transparent | neutral-500 | none | none | not-allowed | — |
| Error | transparent | error-500 | none | none | pointer | — |

Contrast: Default 7.59:1 ✅ AAA (white) · Hover 6.94:1 ✅ AA · Error 5.20:1 ✅ AA

### Input / Text Field
Font 400 14px. Radius is 12px in Pastel and 8px in Apple. Size, padding and radius per theme now come from the shared controls: see [Shared form controls (#362)](#shared-form-controls-362).

| State | Background | Text | Border | Shadow | Cursor | Focus ring |
|---|---|---|---|---|---|---|
| Default | white | ink (placeholder neutral-600) | `1px solid neutral-500` | none | text | — |
| Hover | white | ink | `1px solid neutral-600` | none | text | — |
| Focus | white | ink | `1px solid primary-600` | `0 0 0 4px oklch(55% 0.171 290 / 0.18)` | text | border + halo |
| Disabled | neutral-100 | neutral-500 | `1px solid neutral-200` | none | not-allowed | — |
| Error | white | ink | `1px solid error-500` | `0 0 0 4px oklch(55% 0.14 25 / 0.15)` | text | — |

Contrast: Text 17.37:1 ✅ AAA · Placeholder 5.52:1 ✅ AA · Border 3.37:1 ✅ UI · Helper text error-500 on white 5.20:1 ✅ AA

### Shared form controls (#362)
Every text field, select, textarea and selectable chip is to render a shared control from `client/src/shared/ui`; the migration finished in wave 5b (#362). Consumers pick a variant and pass layout (width, margins) only, never radius or padding. Which files use them, and which stay as exceptions, is in the [form controls audit](form-controls-audit.md).

| Variant | Used for | Height | Padding | Radius token |
|---|---|---|---|---|
| Field, default | Settings and form fields, selects | 40px (`h-10`) | 8px 12px (`px-3 py-2`) | `rounded-field` |
| Field, compact | Dense rows (member role, new-task targets) | 36px (`h-9`) | 0 10px (`px-2.5`) | `rounded-field` |
| Field, toolbar | Toolbar search and filters | 36px, 44px on coarse pointers | 0 14px (`px-3.5`) | `rounded-toolbar` |
| Textarea | Multi-line fields | grows with rows | default 8px 12px, compact 6px 10px | `rounded-field` |
| Chip | Selectable filter chips | 28px (`h-7`) | 0 10px; 4px start inset with an avatar | `rounded-chip` |

Radius tokens by theme:

| Token | Pastel | Apple (light and dark) |
|---|---|---|
| `rounded-field` (`--ui-radius-field`) | 12px (`--radius-md`) | 8px (`--radius-md`) |
| `rounded-chip` (`--ui-radius-chip`) | pill | 8px |
| `rounded-toolbar` (`--ui-radius-toolbar`) | pill | 8px |

States, defined once in `fieldClass` and `chipClass`:

- **Field default and hover:** `border-field` on `bg-surface`; hover raises the border to `border-field-hover` (enabled, valid fields only).
- **Field focus:** `border-focus` plus the `shadow-focus` halo.
- **Field invalid:** `aria-invalid` gives `border-error-500` and the `shadow-invalid` halo, and wins over hover and focus. `FormField` sets `aria-invalid` and links its hint and error with `aria-describedby`.
- **Field text:** 14px (`text-sm`) with a pointer; on touch screens (coarse pointers) the base size, 16px in Pastel and 17px in Apple, so iOS Safari does not zoom in when a field gets focus.
- **Field disabled:** `bg-subtle`, `border-line`, `text-disabled`, not-allowed cursor. A readOnly field marked `aria-disabled` (kept focusable, e.g. a list at its limit) gets the same background, text and cursor, and no hover border.
- **Chip:** neutral tone `bg-subtle text-content`, hover `bg-contrast`; a caller tone (a label colour) replaces it. Selected adds `ring-2 ring-content` and a check icon, so selection never rests on colour alone. Focus uses the `outline-focus` ring; press scales to .97 (off with reduced motion).
- **Select:** the native `<select>` (keyboard and mobile pickers stay native) with one shared chevron. Searchable pickers stay on the Tracker property picker; no new searchable picker. One exception: Planning's Epic filter (#602) uses checkboxes, because each Epic needs its own details button and a listbox option cannot hold one.
- **Field shell:** `fieldShellClass` puts the field look (border, radius, background, hover, focus) on a wrapper whose own input stays borderless, for token or combobox fields such as the assignee picker. It is at least 40px tall and shows focus while anything inside has focus.
- **FormField:** label (`text-sm`, weight 600, `text-label`; can be visually hidden), optional hint (`text-muted`) and error (`text-error-500`) under the field.

Intentional changes in this contract:

- Default field padding is 8px 12px at a fixed 40px height (the Input atom above said 10px 14px). One height per variant keeps a field and a select side by side the same size.
- FormField labels use weight 600, not the 700 in the Form Group molecule.
- Field text keeps weight 400, as the app shipped before #362 (this atom used to say 500).
- On the Invite Member row the Invite button takes the field height (40px) from the `sm` breakpoint up.
- Apple chips and toolbar fields use `--radius-md` (8px) instead of a pill.
- The Invite Member role select now has the accessible name "Role".
- The member row role select grows from about 30px to the compact 36px height.

Wave 2 (Settings forms and My Work) adds these intentional changes:

- Workspace name, board name and the workload limit used 16px text; they now use the shared 14px field text like every other field.
- The password and profile fields take FormField's label (weight 600, `text-label`, 4px gap above the field).
- An empty workspace or board name, which already showed the error border, is now also marked `aria-invalid`. The password field that shows an error carries `aria-invalid` too.
- My Work toolbar search and filters: 8px radius in Apple instead of a pill (Pastel stays a pill); the search icon uses `text-muted`; the filters get the shared chevron.
- New-task workspace and column pickers: compact padding (10px instead of 8px), the shared chevron, and a red invalid border when the column is missing.
- Segmented toggles (My Work Active/All, the new-task Board/Tracker destination) are segmented controls, not fields or chips, and keep their own styling.

Wave 3 (Board) adds these intentional changes:

- Column settings: name, WIP limit and policy fields use the compact size (about 34px to 36px); the status and auto-assign selects get the shared chevron instead of the browser's own.
- Card start and due date fields grow from about 28px to the compact 36px.
- The Add column title field grows from about 38px to 40px; the add-card checklist field and the typed due date from about 34px to 36px; the add-card description textarea uses the compact padding (6px 10px instead of 8px 10px).
- Focus on the Board New task column select and the assignee field now shows the shared border and halo (the select used an outline; the assignee halo was 3px).
- Card panel Title and Description used 16px text; they now use the shared 14px field text.
- The Board New task dialog's column select gets the shared chevron and the field radius per theme.
- The add-card checklist and description fields, the typed due date and the assignee field take their border, focus and disabled colours from the theme tokens, so Apple dark draws them in its own colours.
- Active filter badges are remove buttons, not selectable chips, and stay as they are.

Wave 4 (Tracker) adds these intentional changes:

- Project create and rename, phase name and subtitle, and the project icon search use the compact field (padding 12px to 10px); the project icon trigger looks like a compact field and shows focus with the shared border and halo.
- Timeline phase name and date fields were 44px tall on every pointer; they now use the default 40px field.
- Rail date fields (item detail rail, phase editor, row date popover) grow from about 30px to the compact 36px.
- Tracker list search uses the toolbar field like My Work: pill in Pastel, 8px in Apple, surface background instead of a grey fill; its search icon is 15px in `text-muted` with 36px start padding, as in My Work.
- The property picker's search, in Tracker and in the Board card option lists, is now a compact bordered field inside the popover instead of a borderless row with a bottom rule. Focus shows the shared border and halo (Apple keeps its focus outline).
- Property picker triggers take the theme chip radius. Only the small compact and row triggers change on screen: from a pill to 8px in Apple. That includes the compact pickers on Board cards.
- The Tracker item page title and description, and the create composer's description, stay borderless editors.
- On touch screens every shared field uses the base text size (16px Pastel, 17px Apple) instead of 14px, so the 16px-to-14px changes in waves 2 and 3 apply to pointer screens only.

Wave 5a (the remaining fields outside sign-in) adds these intentional changes:

- Focus page task search was a 40px pill with its own grey border; it uses the toolbar field (pill in Pastel, 8px in Apple, 36px, 44px on touch).
- Global search (Cmd K) uses the default field: field border and focus halo instead of its separator border and selected ring.
- Checklist "Add an item" grows from about 32px with a light border to the compact 36px field.
- Pick username and the ticket intake title, description and message used 16px text; they use the shared field text (14px with a pointer, 16px on touch).
- Agent chat message and the new workspace name field take the default 40px field.

Wave 5b (sign-in page and chat composer) finishes the migration:

- Sign-in fields (username, display name, password) were about 44px tall with 16px text and their own neutral-400 icons; they use the default field with a leading icon (40px, 14px with a pointer, 16px on touch, icon in `text-muted`). The sign-in page only renders in Pastel light.
- The show/hide password button sits in the field's `trailing` slot: 44px wide and the field's 40px tall (it was a 44px square).
- A sign-in the server rejects (wrong credentials, taken or invalid username: 400, 401, 409, 422) marks Username and Password `aria-invalid` and links them to the error message. A network failure only shows the message; the fields no longer turn red for it.
- The chat composer takes `textareaClass` (field radius per theme, focus halo, 16px on touch) and keeps its auto-grow bounds.
- `inputBaseClass`, `inputOkClass` and `inputErrClass` are removed; fields use the shared controls only.

### Badge / Tag
Radius pill. Font 700 12px. Padding 6px 10px; **dense** size 4px 10px for inline/row chips. Variants = 6 category colors (`{cat}-200` bg + `{cat}-700` text) and **status** (semantic `-100` bg + `-900` text; primary uses `-100` + `-800`). Status chips are shape-only: pill + 700 + 12px in the dense size (`tagClass`); colors stay semantic.

| State | Background | Text | Border | Shadow | Cursor | Focus ring |
|---|---|---|---|---|---|---|
| Default | `{cat}-200` | `{cat}-700` | none | none | default | — |
| Hover (clickable only) | `{cat}-100` | `{cat}-700` | none | none | pointer | — |
| Focus (clickable only) | `{cat}-200` | `{cat}-700` | none | none | pointer | ring |
| Disabled | neutral-100 | neutral-500 | none | none | not-allowed | — |
| Error | error-100 | error-900 | none | none | default | — |

Contrast: Default ≥5.39:1 ✅ AA (all 6) · Hover ≥6.21:1 ✅ AA · Error ✅ AAA

### Link
Font 700. Standalone links underline on hover only (`linkClass`). Links inside running prose keep a permanent underline (offset 3px, `proseLinkClass`) so they never rely on color alone (WCAG 1.4.1).

| State | Background | Text | Border | Shadow | Cursor | Focus ring |
|---|---|---|---|---|---|---|
| Default | transparent | primary-600 | none | none | pointer | — |
| Hover | transparent | primary-700 + underline (offset 3px) | none | none | pointer | — |
| Focus | transparent | primary-700 | none | none | pointer | ring |
| Disabled | transparent | neutral-500 | none | none | not-allowed | — |
| Error | transparent | error-500 | none | none | pointer | — |

Contrast: Default 5.19:1 ✅ AA · Hover 7.59:1 ✅ AAA · Error 5.20:1 ✅ AA

---

## Copy Guidelines

**Register:** Neutral-friendly, with casual-lite moments. Sentence case, verb-first CTAs. No emoji in system copy. Errors, permissions, and destructive actions stay plain.

### CTA Style
| Surface | Copy |
|---|---|
| Primary action | "New task" · "Create board" · "Add to board" |
| Secondary action | "Not now" · "Cancel" |

### Error Messages
| Type | Copy |
|---|---|
| Validation | "That name's already taken. Try another." |
| Action failed | "Couldn't save your changes. Check your connection and try again." |
| Permission | "You don't have access to this workspace. Ask an owner to invite you." |

### Placeholders
- "What needs doing?"
- "Search tasks…"
- "Board name"

### Empty State
"Clean slate. Add your first task and get rolling."

### Success / Celebration / Nudge
- Success: "Task created." · "Board saved."
- Celebration: "Review is all clear. Nice work this week."
- Nudge: "3 tasks due Friday. You're on track."

### Illustration
Playful moments (empty states, celebration, nudges) may use a Camel character. Source it from `camel-lottie/`; do not copy the reference's sticky-note mascot or hand-drawn avatars.
Summary and stat cards may also use small non-character object illustrations (calendar, checklist, stopwatch, progress ring). Keep them flat, pastel and decorative (`alt=""`), shipped as WebP from original prompts, not traced from the reference art.
People's avatars use the Avatartion parts (DrawKit artwork) that the server composes into SVG; see `server/src/modules/auth/avatar/NOTICE.md`. With no saved avatar, show the sign-in photo, then initials on a category pastel (`cat-*-200` with `cat-*-700` text). Never assign a random avatar.

---

## Molecules (Examples)

### 1. Search Bar = Input + Button (Primary)
- Pill container, white, shadow-md; search icon neutral-600; placeholder "Search tasks…"
- Button Primary (ink) in Default state, label "Search"

### 2. Form Group = Label + Input + Error Text
- Label: neutral-700, sm (14px), weight 700
- Input in **Error** state (error-500 border + halo)
- Helper text: error-500, sm — "That name's already taken. Try another."

### 3. Filter Row = Badge ×N + Link("Clear all")
- Category tags in Default state, clickable (Hover/Focus apply)
- Link in Default state: "Clear all"

### 4. Board Column (composition reference)
- Column: `{cat}-100` surface, radius lg (18px), padding 10px; header ink 700 15px + count pill (white bg, neutral-700) + status icon in `{cat}-700`
- Card: white, radius lg, shadow-md; tags row + key (neutral-600, 11px); title md weight 700; progress bar (neutral-100 track, ink fill, pill); meta neutral-600 14px; avatars 24px with 2px white border
- Board sits inside the white content panel (the canvas frames it)
