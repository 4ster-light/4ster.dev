<div align="center">

# [4ster.dev](https://4ster.dev)

[![CI](https://img.shields.io/github/actions/workflow/status/4ster-light/4ster.dev/ci.yml?branch=main&label=CI&style=flat-square&logo=githubactions&logoColor=white)](https://github.com/4ster-light/4ster.dev/actions/workflows/ci.yml)
[![Sponsor](https://img.shields.io/badge/Sponsor-GitHub%20Sponsors-EA4AAA?style=flat-square&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/4ster-light)
[![Other sponsorship options](https://img.shields.io/badge/Other%20sponsorship-4ster.dev-1f7a6e?style=flat-square&logo=astro&logoColor=white)](https://4ster.dev/sponsor)

[![Code License: Apache 2.0](https://img.shields.io/badge/code-Apache%202.0-blue?style=flat-square&logo=apache&logoColor=white)](LICENSE)
[![Content License: CC BY-NC-SA 4.0](https://img.shields.io/badge/content-CC%20BY--NC--SA%204.0-ef9421?style=flat-square&logo=creativecommons&logoColor=white)](https://creativecommons.org/licenses/by-nc-sa/4.0/)

</div>

<br>

## Blog content conventions

Blog posts live in `src/content/posts/` and use frontmatter metadata.

Required / supported fields:

- `title`: post title
- `description`: short summary
- `date`: publication date
- `lang`: `en` or `es`
- `translationKey`: optional shared key used to pair translated versions
  of the same post
- `tags`: optional tag list
- `is-preview`: optional boolean for unpublished draft posts

### Post images

Upload post images through Keystatic (or place them under
`src/assets/uploads/<post-slug>/`) and reference them in Markdown as
`![alt](/uploads/<post-slug>/<file>)`. At build time `src/lib/marked.ts` resolves
those paths against `src/assets/uploads` via `src/lib/post-images.ts` and
Astro's image service (`imageService: "compile"`) emits responsive WebP
variants with width/height attributes. The first image in a post loads eagerly
with `fetchpriority="high"`; the rest are lazy-loaded. SVG and GIF files are
served as original hashed assets. Images outside `/uploads/` (e.g. remote URLs
in READMEs) are rendered as plain lazy-loaded `<img>` tags.

### Bilingual workflow

- Use `lang: "en"` for English posts and `lang: "es"` for Spanish posts.
- If a post exists in both languages, give both files the same `translationKey`.
  `pnpm run check` rejects a key that appears twice in one language.
- The URL space is symmetrical for both languages:

  | Content | English            | Spanish            |
  | ------- | ------------------ | ------------------ |
  | Post    | `/en/posts/[slug]` | `/es/posts/[slug]` |
  | Listing | `/en/blog`         | `/es/blog`         |
  | Feed    | `/en/rss.xml`      | `/es/rss.xml`      |

- `/blog` redirects to `/en/blog`, and legacy `/posts/[slug]` URLs redirect to
  the locale route.
- `/rss.xml` is the aggregate feed. RSS 2.0 has no per-item language, so its
  items carry `<dc:language>` and the channel omits `<language>`.
- The sitemap emits `hreflang` alternates for translated pairs, with
  `x-default` pointing at the English URL.
- Post chrome (dates, reading time, pagination labels) follows the post
  language; the shared navigation and the static pages are English.

### Example

```mdoc
---
title: "Hello World!"
description: "..."
date: 2024-12-01
lang: "en"
translationKey: "hello-world"
tags: ["personal"]
---
```

## Available Commands

| Command              | Purpose                                          |
| -------------------- | ------------------------------------------------ |
| `pnpm run dev`       | Start development server                         |
| `pnpm run build`     | Sync content, build, and regenerate worker types |
| `pnpm run preview`   | Build and preview the production build locally   |
| `pnpm run deploy`    | Build and deploy to Cloudflare with `cf deploy`  |
| `pnpm run fmt`       | Format files with Biome                          |
| `pnpm run lint`      | Lint and apply safe fixes with Biome             |
| `pnpm run check`     | Sync, type check, and validate post pairing      |
| `pnpm run sync`      | Regenerate Astro content types                   |
| `pnpm run types`     | Regenerate `.cloudflare/types/index.d.ts`        |
| `pnpm run test`      | Run the Vitest and Playwright suites             |
| `pnpm run test:unit` | Run Workers/D1 tests with Vitest                 |
| `pnpm run test:e2e`  | Run focused browser tests with Playwright        |

Formatting and linting use [Biome](https://biomejs.dev/) (`biome.json`);
package management uses pnpm.

### Local secrets

`cloudflare.config.ts` declares the Worker's secrets (`GH_API` and the Keystatic GitHub OAuth
variables). `.env.development` is the committed empty template loaded by Vite during `pnpm run dev`;
put real local values in the git-ignored `.env.development.local` (or export them in your shell).
Without values locally, Keystatic login redirects to `/keystatic/setup`. On Cloudflare, manage the
deployed values with `cf workers secrets`.

## Testing

The Vitest suite uses `@cloudflare/vitest-plugin` to run inside the Workers runtime with a real,
isolated D1 database. It applies the tracked migrations automatically, so no local database setup
is required. It covers interaction repository behavior and the consent guards on the API routes.

The Playwright suite runs Chromium against the Astro dev server and mocks the interaction API
responses. It focuses on the consent gate, read-only mode, persistence across reloads, and safe
rendering of comment text. Install the browser once with:

```sh
pnpm exec playwright install chromium
```

`pnpm run test` runs both suites. CI runs them after the formatting and type checks. The Vitest
suite also covers the RSS and sitemap builders and the shared like key; the Playwright suite adds
the language addressed listings, the `/blog` redirect, the translation switch, and the
per-language feed discovery link.

## Post interactions and D1

Likes and comments are stored in Cloudflare D1. Likes use an anonymous, HTTP-only visitor cookie and
are keyed by the post's `translationKey` (or its id when untranslated), so both halves of a
translation pair share one counter; the primary key allows one like per key and visitor, and
clicking again removes it. Comments stay keyed by post slug, so each language keeps its own thread.
The
optional cookie requires explicit prior consent. Denying it expires the cookie and disables likes
and comment submission, while public comments remain readable without cookies. Likes live at
`/api/likes/[key]` (the shared interaction key) and comments at `/api/posts/[slug]/comments`. This is not
authentication: clearing cookies or changing browsers creates a new visitor. Comments have basic
validation, a honeypot, and per-visitor rate limiting. Add moderation and stronger anti-spam
controls as the feature evolves.

### Local database

Local development uses an isolated SQLite database under `.cloudflare/state/`. The entire
`.cloudflare/` directory is git-ignored, so local likes, comments, and other test data are never
committed or deployed. Only the schema files in `migrations/` are tracked.

Apply pending migrations to the local database before starting Astro:

```sh
pnpm exec cf d1 migrations apply 3f4e41db-e71d-4ba7-b8c6-af7a5d221f06 --local
pnpm run dev
```

Always use `--local` for development data. Do not export or import this database into production.

### Dev previews

The `dev` branch is wired to a Cloudflare Worker Preview with `auto_build: false`, so pushes to
`dev` do not consume build minutes or deploy until you trigger a build manually from the Cloudflare
dashboard (Workers & Pages → `aster` → Previews → `dev` → Build). Preview URL:
`https://dev-aster.davidvivarbogonez.workers.dev`.

CLI equivalents:

```sh
pnpm exec cf builds previews list --worker abb9fd5df8d3425885f38b796365b50b
pnpm exec cf builds previews create-build c7bf9c82bf6944e3b48b27e0d0e37336 \
  --worker abb9fd5df8d3425885f38b796365b50b --branch dev
pnpm exec cf builds previews list-builds c7bf9c82bf6944e3b48b27e0d0e37336 \
  --worker abb9fd5df8d3425885f38b796365b50b
```

Previews use isolated dev resources from the `isPreview` branch of `cloudflare.config.ts`
(`aster-interactions-dev` D1, `aster-session-dev` KV), not production data. Apply migrations to the
dev database with `pnpm exec cf d1 migrations apply 51d49a6f-8410-4fdf-b490-9e58e76a35c6`.
Preview secrets are not inherited from production; configure Preview Base secrets in Cloudflare if
Keystatic login or the authenticated GitHub projects API is needed on a Preview.

### Production database

The production binding is named `DB` and its database ID is configured in `cloudflare.config.ts`.
For the initial setup on a new Cloudflare account, create an empty database, copy the returned ID
into that file, and apply only the tracked schema migrations:

```sh
pnpm exec cf d1 create aster-interactions
pnpm exec cf d1 migrations apply 3f4e41db-e71d-4ba7-b8c6-af7a5d221f06
```

`cf d1 migrations apply` targets Cloudflare unless you pass `--local`; using the database ID keeps
the production target unambiguous. Migration files are read from `migrations/` (`--dir` defaults to
`./migrations`). For later schema changes, add a new SQL file in `migrations/` and run the last
command again. Do not edit migrations that have already been applied to production.

`cf deploy` builds and deploys the Worker using `cloudflare.config.ts`:

```sh
pnpm exec cf deploy
# or validate the build and upload without deploying:
pnpm exec cf deploy --dry-run
```

## Social preview image

`public/og.png` is generated from `src/assets/og.svg`. Social platforms don't render SVG
`og:image` files, so the raster version is the one that is served. To regenerate it after editing
the SVG:

```sh
# Inter is served from public/fonts; install it so the renderer can use it
cp public/fonts/Inter-*.ttf ~/.local/share/fonts/ && fc-cache -f
firefox --headless --window-size=1200,630 \
  --screenshot=public/og.png "file://$PWD/src/assets/og.svg"
```

## Tech Stack

- **Frontend**: Daisyui 5 + Tailwind CSS 4 + Astro
- **Deployment**: Cloudflare Workers (via `cf deploy`)

CI/CD handles automatic deployments on push to main.

## License

- **Site content** (blog posts, `src/content/posts/*`, in both English and Spanish):
  [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). See
  <https://4ster.dev/license> for details.
  - **AI training & TDM reservation**: Under CC BY-NC-SA 4.0 NonCommercial terms and Article 4(3)
    of EU Directive 2019/790 (DSM Directive), text and data mining (TDM) rights are expressly
    reserved; automated scraping or ingestion of `src/content/posts/*` for commercial AI model
    training or dataset creation is not permitted.
- **Source code** (everything else in this repository): Apache 2.0, see `LICENSE`.
