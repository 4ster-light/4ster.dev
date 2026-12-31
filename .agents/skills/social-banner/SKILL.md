---

name: social-banner
description: Regenerate 4ster.dev's social banners (LinkedIn, X/Twitter, Bluesky and the Open Graph card) from banner.config.json. Use when asked to change the banner name, tagline, accent colour, stack list, terminal snippet or profile artwork, or when the banner PNG/SVG assets need rebuilding.
---

# Social banners

One HTML/CSS template and one JSON config generate every banner. Do not edit
the PNGs or SVGs by hand: edit the config (or the template), then rebuild.

The skill lives at `.agents/skills/social-banner/`, the Agent Skills location
that Pi, Antigravity and opencode all scan, so there is no per-harness copy.
Pi exposes it as `/skill:social-banner`.

## Where things live

Paths are relative to this skill directory unless noted.

| Path                          | Purpose                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `../../../banner.config.json` | **Source of truth**: name, tagline, accent colour, stack, terminal session.                                                                 |
| `template.html`               | Page structure. `{{TOKENS}}` are replaced by `lib/template.mjs`.                                                                            |
| `template.css`                | All layout and styling. Sizes derive from `--h`/`--w`; only `data-target` knobs differ per network.                                         |
| `lib/targets.mjs`             | Canvas sizes, safe-zone variables, grid/glow decor values, accent tints.                                                                    |
| `lib/fonts.mjs`               | `@font-face` manifest (files under `../../../public/fonts`) shared by the HTML page and the SVG export.                                     |
| `lib/config.mjs`              | Loads and validates the config.                                                                                                             |
| `lib/template.mjs`            | Injects config values into the template.                                                                                                    |
| `lib/views.mjs`               | Phone/desktop mock-ups and the crop/avatar safe-zone checks.                                                                                |
| `lib/capture.mjs`             | Samples the rendered DOM into vector primitives.                                                                                            |
| `lib/svg.mjs`                 | Serialises the sample to a standalone SVG (decor layers are drawn from the same numbers as the CSS).                                        |
| `build.mjs`                   | Orchestrates the render: PNG (1x + @2x), SVG, and a debug HTML copy per target. Also exported through `../../../scripts/build-banners.mjs`. |
| `../../../dist/banners/`      | **Output** (git-ignored).                                                                                                                   |

## Rebuild all assets

```sh
pnpm run build:banners
```

That is the exact command to run whenever banner text, theme or the terminal
snippet changes. It writes, for every target, `<id>.png` (exact network size),
`<id>@2x.png` (high-DPI), `<id>.svg` (standalone, fonts embedded) and
`<id>.html` (the rendered page, for inspecting the layout in a browser).

Targets that declare `views` (every social banner except LinkedIn today) also
get `<view>-<id>.png` + `.html`, e.g. `mobile-twitter.png` and
`desktop-twitter.png`: the banner rendered in that header box, with the
network's crop and the profile avatar drawn over it, so the composition can be
judged at the size people actually see it.

The `og-card` target carries `publish: { file: "public/og.png", from: "png" }`,
so this command also overwrites the site's `og:image` (`src/lib/site.ts` →
`/og.png`). Rebuilding the banners is therefore enough to refresh link
previews; no separate copy step.

Options:

```sh
pnpm run build:banners -- --only linkedin,og-card   # subset of targets
pnpm run build:banners -- --out /tmp/banners        # different output directory
```

`dist/` is also Astro's build directory, and `pnpm run build` empties it. Re-run
`pnpm run build:banners` after a site build if you need the files back.

## Targets and safe zones

| id         | Canvas     | Ratio  | Avatar safe zone    | Notes                                                                                                                                                                                                                                                                                           |
| ---------- | ---------- | ------ | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `linkedin` | 1584 × 396 | 4:1    | left 26 %           | The round profile photo overlaps the bottom-left. Text starts at 30 % (26 % safe zone + 4 % gutter); the terminal keeps a 9 % margin from the right edge.                                                                                                                                       |
| `twitter`  | 1500 × 500 | 3:1    | left 19 % + 5 %     | Avatar only covers the bottom-left corner, so content starts at 24 % and the terminal stops 10.5 % before the right edge. The 3:1 image is shown whole on phones; desktop web shows it at 600 × 200 with a 141 px avatar over the bottom-left, which the build simulates.                       |
| `bluesky`  | 1500 × 500 | 3:1    | left 22.5 % + 5.5 % | Upload the `@2x` file (3000 × 1000). Phones crop ~7 % off each side (`object-fit: cover`), which pushes the avatar inward: content starts at 28 %, the terminal keeps 13 %, and the site wordmark is raised (`--site-bottom: 15`) because desktop web also crops 12.5 % off the top and bottom. |
| `og-card`  | 1200 × 630 | 1.91:1 | none                | Link preview for 4ster.dev. No avatar padding, wider margins (8 %), larger type and terminal, centred two-column composition. Published to `public/og.png`.                                                                                                                                     |

Rules of thumb:

- The avatar safe zone only needs to cover the _lower_ left corner, but keep the
  whole text column out of it: it is measured on the uncropped canvas, and the
  build converts it through each phone's crop before checking.
- `--safe` + `--gutter` is where the text starts; `--edge` is the terminal's
  right margin. On Bluesky these are larger because the phone crop eats ~7 % on
  each side.
- Keep the composition slightly below the vertical centre (`--shift-u: 4`,
  i.e. +4 % of the canvas height): the avatar and the site wordmark occupy the
  bottom corners, so a dead-centre block reads high on a phone. Increase it to
  move down, decrease it to lift text away from a profile picture.
- The top accent line is OG-only (`decor.topAccent`); the wide banners use just
  the grid and the radial glow on their top edge.
- OG cards have no avatar and no crop; keep the 8 % margin so nothing is
  clipped by rounded preview corners.
- Each network's layout knobs are the `css` values in `lib/targets.mjs`
  (`--safe`, `--gutter`, `--edge`, `--terminal-ratio`, `--name-scale`,
  `--shift-u`, `--site-bottom`).

## Editing the content

`banner.config.json`:

| Key             | Meaning                                                                                                                                            |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`          | Wordmark, flanked by the sparkle icons (e.g. `λster`).                                                                                             |
| `tagline`       | Tracked uppercase eyebrow above the name (e.g. `Open Source Developer`).                                                                           |
| `fullName`      | Secondary line under the name; omit for none.                                                                                                      |
| `accentColor`   | Hex colour. Bright/deep variants, glow and borders are derived from it.                                                                            |
| `website`       | Bottom-right wordmark; omit for none.                                                                                                              |
| `stack`         | Array of lines under the rule. Keep each line short (fits the identity column).                                                                    |
| `showSparkles`  | `false` removes the two sparkle icons.                                                                                                             |
| `terminalTitle` | Left label in the terminal header bar.                                                                                                             |
| `terminalUser`  | Right label in the terminal header bar.                                                                                                            |
| `terminalLines` | Array of `{ "command": "...", "output": "..." \| ["..."] }` (or plain strings for commands only). A blinking cursor row is appended automatically. |
| `output.dir`    | Output directory, default `dist/banners`.                                                                                                          |

Inside `command`/`output` strings, wrap text in `[[double brackets]]` to render
it in the accent colour. Spaces are preserved (`white-space: pre`), so align
columns with literal spaces.

Keep the terminal to roughly 4–6 visible rows for the wide banners; it scales
with the canvas height, but more rows crowd the 396 px tall LinkedIn cover.

## How the build works

1. `lib/template.mjs` injects the config into `template.html` + `template.css`
   (text, CSS custom properties for the palette, `@font-face` rules).
2. Chromium (Playwright) renders the page at the exact canvas size with
   `deviceScaleFactor: 2`; two screenshots produce `@1x` and `@2x` PNGs. The
   blinking cursor is frozen visible for the stills via the `capture` class.
3. `lib/capture.mjs` walks elements marked `data-svg`, reads
   `getComputedStyle`/`getBoundingClientRect`, and returns boxes, text runs
   (with font metrics) and inline SVG paths. `lib/svg.mjs` converts that to SVG
   and draws the decorative grid, glow and top accent from the shared numbers.
   That is why the SVG and PNG layouts match — there is no second layout pass.
4. Fonts are bundled from `public/fonts` (Fira Code and Fira Sans woff2 subsets
   with their unicode ranges). The PNG uses `file://` `@font-face` URLs; the
   SVG embeds the same files as base64 so it stays standalone and renders
   identically elsewhere.
5. Targets with `publish` copy one rendered PNG into the site tree (the OG card
   updates `public/og.png`, which the `og:image` meta tag points at).
6. For targets with `views`, `lib/views.mjs` maps each header box's
   `object-fit: cover` crop and avatar disc back onto the canvas and flags any
   `data-svg` element that would be cropped or sit under the avatar. Those show
   up as `safe-zone warnings` in the build log — treat them as errors. The
   same module renders the `<view>-<id>.png` mock-ups.

The name star glyphs (`✰`, U+2730, extracted from Noto Sans Symbols 2) are
real inline `<svg>` paths rather than raw text, so they never rely on a
fallback font or show tofu in headless browsers or standalone SVGs. Keep it
that way: any new glyph must be covered by a bundled font, or drawn as a path.

The wordmark is a flat accent colour (no gradient / `background-clip: text`);
the eyebrow is semibold (`600`) so `OPEN SOURCE DEVELOPER` survives small
sizes. Both come from `template.css`.

## Checklist after a rebuild

1. The build log lists all four targets with no `overflow warnings` and no
   `safe-zone warnings`.
2. Open each `dist/banners/<id>.png` and check for tofu boxes (missing glyphs)
   and text/terminal overlap.
3. Check `dist/banners/<view>-<id>.png` for the phone/desktop framing.
4. For a layout tweak: open `dist/banners/<id>.html` in a browser, adjust
   `template.css` or `lib/targets.mjs`, then rebuild.

## Adding a network

Add an entry to `TARGETS` in `lib/targets.mjs` (id, label, width, height,
`css` knobs, `decor` — grid, glow and whether the top accent applies — and
optional `views` describing the phone/desktop header box and avatar geometry:
`{ id, label, width, height, avatar: { size, left, overlap } }`). No other file
needs to change. Choose `--safe`/`--gutter` from the profile-avatar overlap and
keep `--edge` at 8–10 % plus whatever the view's crop eats.
