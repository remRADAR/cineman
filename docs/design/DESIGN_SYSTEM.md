# iPMan / CinemaMan — Unified Design Specification

Status: Stage 2 of the design refinement mission. Single source of truth for the visual system shared by
the native Compose app (Android mobile, Android TV, desktop) and the web PWA.

Implementations of this spec:

| Platform | File |
|---|---|
| Native tokens | `composeApp/src/commonMain/kotlin/com/nuvio/app/core/ui/Tokens.kt` |
| Native type scale | `composeApp/src/commonMain/kotlin/com/nuvio/app/core/ui/TypeScale.kt` |
| Native palette | `composeApp/src/commonMain/kotlin/com/nuvio/app/core/ui/ThemeColors.kt` |
| Native theme wiring | `composeApp/src/commonMain/kotlin/com/nuvio/app/core/ui/Theme.kt` |
| Native page gutters | `composeApp/src/commonMain/kotlin/com/nuvio/app/core/ui/PageLayout.kt` |
| Native responsive helpers | `composeApp/src/commonMain/kotlin/com/nuvio/app/core/ui/ResponsiveLayout.kt` |
| Web tokens | `web/src/styles.css` (`:root` custom properties) |

Platform-specific values are allowed only where the interaction model genuinely differs (hover,
focus-visible, pointer cursors, CSS grid). Colour, type, spacing, radius, elevation, motion and
breakpoint values are shared.

---

## 1. Colour

Default palette is `ThemeColors.CinemaOs` (zinc/black surfaces, white accent). The same values are
`--color-*` in `web/src/styles.css`.

### Surfaces (background hierarchy)

| Token | Value | Use |
|---|---|---|
| `background` | `#09090B` | App background, top bar |
| `backgroundAmoled` | `#000000` | Player surface, AMOLED mode |
| `surface` | `#111113` | Sidebar, sheets, dialogs |
| `surfaceCard` | `#18181B` | Cards, inputs, list rows |
| `surfacePopover` | `#18181B` | Popovers |

### Text

| Token | Value |
|---|---|
| `textPrimary` | `#F5F7F8` |
| `textSecondary` | `#B8BEC5` |
| `textMuted` | `#969CA3` |
| `textDisabled` | `textMuted` at 0.38 |
| `textInverse` | `#111111` |

### Accent and state

| Token | Value |
|---|---|
| `accent` | `#FAFAFA` |
| `accentStrong` | `#E4E4E7` |
| `onAccent` | `#09090B` |
| `focusRing` | `#FFFFFF` |
| `focusBackground` | `#27272A` |
| `borderSubtle` | `#252A2A` at 0.55 |
| `borderDefault` | `#252A2A` |
| `borderStrong` | `#3A4040` |
| `borderSelected` | `accent` at 0.75 |
| `success` | `#66BB6A` |
| `warning` | `#FFC857` |
| `danger` | `#E36A8A` |
| `info` | `#42A5F5` |

### Overlays

`overlayScrim` black 0.56 · `overlayHover` white 0.08 · `overlayPressed` white 0.12 ·
`overlaySelected` white 0.15 · `skeleton` white 0.06.

### Player

`playerControlsBackground` black 0.72 · `playerControlsForeground` white ·
`playerTimelineTrack` white 0.30 · `playerTimelineFill` accent · `playerSubtitlePreview` black 0.55.

**Resolved duplication:** the web stylesheet previously used a red accent (`#e50914`) and a
`#0a0a0a` background. Both are replaced by the CinemaOS palette above. The three near-black
backgrounds found in Stage 1 are now the single ladder `background` → `surface` → `surfaceCard`.

---

## 2. Typography

Family: **JetBrains Sans** on every platform (native: `composeResources/font/jetbrains_sans_*.ttf`;
web: `web/public/fonts/`, declared with `@font-face`). Fallback stack on web:
`system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`.

Weights: 400 regular, 500 medium, 600 semibold, 700 bold, 800 extrabold.

| Role | Size | Line height | Weight | Letter spacing |
|---|---|---|---|---|
| labelXs | 11 | 14 | 500 | 0 |
| labelSm | 12 | 15 | 500 | 0 |
| bodySm | 13 | 18 | 400 | 0 |
| bodyMd | 14 | 20 | 400 | 0 |
| bodyApp | 15 | 22 | 400 | 0 |
| bodyLg | 16 | 22 | 500 | 0 |
| titleSm | 18 | 22 | 700 | 0 |
| titleMd | 22 | 26 | 700 | 0 |
| titleLg | 28 | 32 | 700 | 0 |
| headline | 26 | 30 | 700 | -0.8 |
| displaySm | 32 | 36 | 800 | 0 |
| pageDisplay | 38 | 42 | 800 | -1.2 |
| displayMd | 48 | 52 | 800 | 0 |

Rules: no global font-size scaling; each role maps to one token. Titles truncate with ellipsis on a
single line in cards; body text wraps. Numerals and punctuation use the same family (JetBrains Sans
covers Latin, digits and common punctuation; CJK falls back to the platform font).

---

## 3. Spacing

Scale (`NuvioTokens.Space`): 0, 0.5, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 18, 20, 22, 24, 28, 32,
36, 40, 48, 56, 64, 72, 80, 96.

Semantic spacing (`NuvioSpacingTokens`):

| Token | Value |
|---|---|
| screenHorizontal | 16 |
| screenTop | 10 |
| screenBottom | 18 |
| sectionGap | 24 |
| listGap | 12 |
| railGap | 14 |
| cardPadding | 18 |
| cardPaddingCompact | 14 |
| controlGap | 8 |
| dialogPadding | 20 |
| sheetPadding | 20 |
| playerOverlayPadding | 24 |

**Resolved duplication:** the two gutter ladders from Stage 1 (`PageLayout.kt` 32/28/24/16 and
`LiveTvLayout.kt` 56/44/32/24/16) are consolidated onto the `PageLayout.kt` ladder, which is the one
used by top-level pages: 16 below 768, 24 at 768, 28 at 1024, 32 at 1440. The web `--page-gutter`
follows the same ladder.

---

## 4. Radii, borders, elevation

Radii: none 0 · xs 4 · sm 6 · md 8 · lg 12 · xl 16 · xxl 24 · full 999.
Semantic: card 24 · compactCard 12 · sheet 24 · dialog 28 · button 16 · chip full · poster 12 ·
avatar full · playerPanel 24.

Borders: hairline 0.5 · thin 1 · medium 2.

Elevation: none 0 · raised 2 · modal 8 · overlay 12 · playerControls 4.

---

## 5. Icons

xs 12 · sm 16 · md 20 · lg 24 · xl 32 · xxl 40. Navigation icon is `xl` (32).

---

## 6. Motion

Durations: instant 0 · fast 150 · normal 220 · sheetEnter 300 · sheetExit 250 · slow 400 ·
cinematic 700 ms.
Easings: standard/emphasized `cubic-bezier(0.2, 0, 0, 1)` · decelerate `cubic-bezier(0, 0, 0, 1)` ·
accelerate `cubic-bezier(0.3, 0, 1, 1)`.

---

## 7. Interactive states

| State | Native | Web |
|---|---|---|
| hover | `overlayHover` (white 0.08) | same |
| pressed | `overlayPressed` (white 0.12) | same |
| selected | `overlaySelected` (white 0.15) | same |
| focus | `focusRing` 2dp border, `focusBackground` fill | `:focus-visible` 2px `--color-focus-ring`, 2px offset |
| disabled | `opacity.disabled` 0.38 | same |

Touch targets: minimum 44px on web (`--touch-target-min`); native controls use the 56dp nav item
height and 48dp avatar as the reference sizes.

---

## 8. Breakpoints and responsive rules

`NuvioTokens.Breakpoint`: phone 0 · largePhone 420 · tablet 600 · largeTablet 840 · desktop 1024 ·
playerWide 1280. Web adds the 1440 gutter step from `PageLayout.kt`.

- **Web shell**: top bar (sticky, `z-sticky-header`) + `1fr 340px` Live TV grid. Below 840px the grid
  collapses to one column with two equal rows (`minmax(0, 1fr)` each) — the previous `45vh` row and
  `60vh` player minimum overflowed short landscape phones and are removed.
- **Poster grid**: `repeat(auto-fill, minmax(140px, 1fr))`, gap `railGap` (14).
- **Compose**: window-size classes via `ResponsiveLayout.kt`; page gutters via `PageLayout.kt`.
- **Android TV**: focus-driven navigation; D-pad focus uses the same `focusRing`/`focusBackground`
  tokens. TV detection is not yet implemented in the shell (Stage 1 finding) — tracked as a Stage 3
  item.

---

## 9. Shell geometry

| Element | Value | Evaluation |
|---|---|---|
| Collapsed sidebar | 68dp | Keep — fits the 32dp nav icon with 18dp padding each side |
| Expanded sidebar | 192dp | Keep — 150dp nav item max width + 2×16dp padding + 10dp slack |
| Nav item height | 56dp | Keep — meets the 48dp touch target with vertical breathing room |
| Web sidebar | 340px | Keep — channel list + 28px logos + metadata |
| Top bar padding | 12px × page gutter | Aligned to the page gutter ladder |

---

## 10. CinemaOS vs Live TV

Both use the same tokens. CinemaOS is a poster/backdrop catalogue (2:3 posters, `railGap` grids,
`titleSm` section headings). Live TV is a channel list + player (channel rows at `bodyMd`, 24px
logos, player on `backgroundAmoled`, controls on `playerControlsBackground`). Neither borrows the
other's layout primitives.

---

## 11. Open items (Stage 3+)

1. TV detection and a TV layout class in the Compose shell.
2. `LiveTvLayout.kt` gutter helper is unused — remove or fold into `PageLayout.kt`.
3. `NuvioTokens` object and `Nuvio*Tokens` data classes duplicate the same values — keep the object
   as the source and have the data classes read from it (already the case in
   `defaultNuvioThemeTokens`).
4. Screenshot regression baselines for web viewports and Compose screens.
