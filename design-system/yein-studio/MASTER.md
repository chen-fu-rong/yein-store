# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Yein Studio
**Generated:** 2026-12-24 12:20:45 (reconciled to implemented dark editorial theme)
**Category:** Photography Studio / Fabrication Studio
**Design Dials:** Variance 3/10 (Centered / Minimal) | Motion 2/10 (Subtle) | Density 6/10 (Standard)

---

## Global Rules

### Color Palette

Warm dark editorial studio palette. Single dark theme for storefront and POS: deep warm ink canvas, elevated stone surfaces, cream text and brass accents. The `night`/`cream` pair is reserved for contrast bands and inverted floating bars (footer, auth side panel, calculator intro/result, home process band, POS sidebar, mobile cart bar). Print media resets tokens to white/black. Implemented as CSS variables in `app/globals.css`.

| Role | Hex | CSS Variable |
|------|-----|--------------|
| Paper / Background | `#12100E` | `--paper` / `--background` |
| Surface / Card | `#1B1714` | `--surface` / `--card` |
| Surface Muted | `#24201B` | `--surface-muted` / `--muted` |
| Ink / Foreground | `#F6F3EC` | `--ink` / `--foreground` |
| Ink Soft / Muted Foreground | `#B3A795` | `--ink-soft` / `--muted-foreground` |
| Line / Border | `#2D2721` | `--line` / `--border` |
| Line Strong | `#4B4136` | `--line-strong` |
| Brass / Primary Accent | `#C79F4F` | `--brass` / `--accent-warm` |
| Brass Strong (text-safe on dark) | `#E8B84B` | `--brass-strong` |
| Brass Soft (badge background) | `#2C2313` | `--brass-soft` |
| Brass Bright (text/focus on dark) | `#E8B84B` | `--brass-bright` / `--ring` |
| Night / Deep Contrast Band | `#0A0908` | `--night` |
| Cream / Band Foreground | `#F6F3EC` | `--cream` |
| Primary Button | `#F6F3EC` bg / `#12100E` text | `--primary` / `--primary-foreground` |
| Destructive | `#B91C1C` | `--destructive` |

**Color Notes:** Paper + ink + brass on a dark warm-stone canvas. Verified contrast: ink `#F6F3EC` on paper `#12100E` 17.13:1, ink on surface `#1B1714` 16.07:1, ink-soft `#B3A795` on paper 8.03:1, ink-soft on surface 7.53:1, brass-bright `#E8B84B` on paper 10.30:1, on surface 9.66:1, brass `#C79F4F` on surface 7.21:1, paper on brass 7.68:1, white on `#A16207` 4.92:1. Line/paper is decorative only. Semantic status chips use translucent dark tints (`bg-{color}-500/10`, `border/ring-{color}-500/30`, `text-{color}-300/200/100`).

### Typography

- **Heading / Display Font:** Space Grotesk (`--font-space-grotesk`) — loaded via `next/font/google` in `app/layout.tsx`, exposed as `--font-display`
- **Body Font:** DM Sans (`--font-dm-sans`) — loaded via `next/font/google`, exposed as `--font-sans`
- **Mono Font:** System monospace stack — `--font-mono` (order codes, IDs, numeric tables)
- **Mood:** minimal, editorial, warm, crafted, precise, functional
- **Fallback:** Myanmar/Burmese text in checkout falls back to system fonts (DM Sans has no Myanmar glyphs)

### Spacing Variables

*Density: 6/10 — Standard*

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | `4px` / `0.25rem` | Tight gaps |
| `--space-sm` | `8px` / `0.5rem` | Icon gaps, inline spacing |
| `--space-md` | `16px` / `1rem` | Standard padding |
| `--space-lg` | `24px` / `1.5rem` | Section padding |
| `--space-xl` | `32px` / `2rem` | Large gaps |
| `--space-2xl` | `48px` / `3rem` | Section margins |
| `--space-3xl` | `64px` / `4rem` | Hero padding |

### Shadow Depths

Deep ink-tinted shadows keep elevation legible on the dark canvas.

| Level | Value | Usage |
|-------|-------|-------|
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,0.35)` | Subtle lift |
| `--shadow-md` | `0 4px 6px rgba(0,0,0,0.4)` | Cards, buttons |
| `--shadow-lg` | `0 18px 40px -28px rgba(0,0,0,0.55)` | Cards, dropdowns |
| `--shadow-xl` | `0 24px 60px -42px rgba(0,0,0,0.65)` | Hero panels, modals |

---

## Component Specs

### Buttons

Implemented in `components/ui/button.tsx` (CVA variants, pill radius, brass focus ring with paper offset).

```css
/* Primary Button */
.btn-primary {
  background: #F6F3EC;
  color: #12100E;
  padding: 12px 24px;
  border-radius: 9999px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}

.btn-primary:hover {
  background: rgba(246, 243, 236, 0.9);
}

/* Secondary / Outline Button */
.btn-secondary {
  background: #1B1714;
  color: #F6F3EC;
  border: 1px solid #4B4136;
  padding: 12px 24px;
  border-radius: 9999px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}

.btn-secondary:hover {
  background: #24201B;
  border-color: rgba(246, 243, 236, 0.3);
}
```

### Cards

```css
.card {
  background: #1B1714;
  border: 1px solid #2D2721;
  border-radius: 24px;
  padding: 24px;
  box-shadow: 0 18px 40px -28px rgba(0, 0, 0, 0.55);
  transition: all 200ms ease;
}

.card:hover {
  border-color: #4B4136;
  transform: translateY(-2px);
}
```

### Inputs

```css
.input {
  padding: 12px 16px;
  border: 1px solid #4B4136;
  border-radius: 12px;
  background: #1B1714;
  color: #F6F3EC;
  font-size: 16px;
  transition: border-color 200ms ease;
}

.input::placeholder {
  color: #B3A795;
}

.input:focus {
  border-color: #C79F4F;
  outline: none;
  box-shadow: 0 0 0 3px rgba(199, 159, 79, 0.2);
}
```

### Modals / Drawers

```css
.modal-overlay {
  background: rgba(10, 9, 8, 0.7);
  backdrop-filter: blur(2px);
}

.modal {
  background: #1B1714;
  color: #F6F3EC;
  border: 1px solid #2D2721;
  border-radius: 24px;
  padding: 32px;
  box-shadow: 0 24px 60px -42px rgba(0, 0, 0, 0.65);
  max-width: 500px;
  width: 90%;
}
```

---

## Style Guidelines

**Style:** Minimalism & Swiss Style with warm editorial studio palette

**Keywords:** Clean, simple, spacious, functional, high contrast, geometric, sans-serif, grid-based, editorial, warm

**Best For:** Enterprise apps, dashboards, documentation sites, SaaS platforms, professional tools, craft storefronts

**Key Effects:** Subtle hover (200-250ms), smooth transitions, subtle card lift, clear type hierarchy, blueprint grid texture (`.studio-grid`, `.studio-grid-dark`), fast loading

### Page Pattern

**Pattern Name:** Editorial product showcase with quote calculator

- **Conversion Strategy:** Clear hero value proposition, featured product, trust/process band, interactive custom quote calculator.
- **CTA Placement:** Hero CTAs (Explore Store / Get a Custom Quote), each product card, final quote calculator actions.
- **Section Order:** Hero > Featured objects > Process band > Quote calculator.

---

## Motion

**Subtle** — transition durations 150–300ms; drawer slide-in 200ms; optional fade-up 260ms.

- `prefers-reduced-motion: reduce` disables animations and collapses transition durations globally.
- No scroll-triggered or layout-shifting animations; hover lifts stay within card transform patterns.

---

## Implementation Notes (Yein Studio webapp)

- `app/globals.css` is the single source of truth for tokens, base typography, `:focus-visible` brass outlines, slider styling, `cursor: pointer` on enabled controls, `color-scheme: dark`, dark form-control defaults, reduced-motion handling, and print rules.
- Tailwind v4 `@theme` remaps the `slate-*` scale into inverted warm stone values (dark backgrounds, light text) and the `violet-*` accent family to brass. This lets the POS workspace, P&L dashboard, and expenses manager inherit the dark theme without markup rewrites. Prefer semantic tokens (`bg-paper`, `bg-surface`, `text-ink`, `text-ink-soft`, `border-line`, `text-brass-strong`, `bg-brass text-night`, `bg-night text-cream`, etc.) in new code.
- `.dark-surface` marks night contrast bands (footer, auth side panels, calculator intro/result, home process band, POS sidebar) and keeps keyboard focus outlines on `--brass-bright`.
- POS order board density and compact cards are intentionally preserved; POS uses `bg-paper` root with remapped slate panels, `bg-night` sidebar, `bg-cream text-night` mobile cart bar, and `bg-brass text-night` primary actions.
- Semantic status chips use translucent dark tints (`bg-{color}-500/10`, `ring/border-{color}-500/30`, `text-{color}-300/200/100`); solid buttons use dark-enough `emerald-700`/`rose-700` with white text for AA contrast.
- Quotation/receipt print styling in `components/studio-voucher.tsx` stays black/white on print via `print:` utilities and the `@media print` token reset in `app/globals.css` (paper/surface/ink/brass variables reset to white/black, slate print overrides for payment history).

---

## Anti-Patterns (Do NOT Use)

- ❌ Heavy text
- ❌ Poor image showcase

### Additional Forbidden Patterns

- ❌ **Emojis as icons** — Use SVG icons (Lucide)
- ❌ **Missing cursor:pointer** — All clickable elements must have cursor:pointer
- ❌ **Layout-shifting hovers** — Avoid scale transforms that shift layout
- ❌ **Low contrast text** — Maintain 4.5:1 minimum contrast ratio
- ❌ **Instant state changes** — Always use transitions (150-300ms)
- ❌ **Invisible focus states** — Focus states must be visible for a11y

---

## Pre-Delivery Checklist

Before delivering any UI code, verify:

- [ ] No emojis used as icons (use SVG instead)
- [ ] All icons from consistent icon set (Lucide)
- [ ] `cursor-pointer` on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] Dark mode: text contrast 4.5:1 minimum on dark surfaces
- [ ] Focus states visible for keyboard navigation
- [ ] `prefers-reduced-motion` respected
- [ ] Responsive: 375px, 768px, 1024px, 1440px
- [ ] No content hidden behind fixed navbars
- [ ] No horizontal scroll on mobile
