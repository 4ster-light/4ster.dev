# AGENTS.md

## Source Of Truth

- Prefer `package.json`, `biome.json`, `cloudflare.config.ts`, `migrations/*.sql`, and
  `src/content.config.ts` over prose when they differ.

## Commands

- Use `pnpm run dev` for local Astro dev.
- Use `pnpm run build` before deployment or when you need the Cloudflare bundle to be regenerated.
- Use `pnpm run preview` to test the production build locally with `astro preview` (the
  Cloudflare adapter's Vite preview server).
- Use `pnpm run lint` for formatting, linting, and import organization with Biome, but expect it to
  modify files because it runs `biome check --fix`.
- Use `pnpm run fmt` when you only want Biome formatting.
- Use `pnpm run check` to sync content, regenerate worker types, and run `astro check` for type
  errors.
- Use `pnpm run sync` to regenerate Astro content types before build/preview.
- Use `pnpm run types` to regenerate `.cloudflare/types/index.d.ts` with `cf workers types`.
- Use `pnpm run test:unit` for Workers-runtime Vitest tests against an isolated D1 database; it
  applies migrations automatically.
- Use `pnpm run test:e2e` for the focused Playwright consent/UI suite; install Chromium once with
  `pnpm exec playwright install chromium`.
- Use `pnpm run test` to run both suites.
- Use `pnpm run build:banners` to regenerate the LinkedIn/X/Bluesky/Open Graph banners into
  `dist/banners/` (PNG at 1x and @2x plus standalone SVGs) from `banner.config.json`. It also
  publishes the OG card to `public/og.png`, which is the site's `og:image`. See
  `.agents/skills/social-banner/SKILL.md` for the safe zones and the config schema.
- Apply pending D1 migrations locally before manually testing interactions:
  `pnpm exec cf d1 migrations apply 3f4e41db-e71d-4ba7-b8c6-af7a5d221f06 --local`.
- Apply migrations to production only with
  `pnpm exec cf d1 migrations apply 3f4e41db-e71d-4ba7-b8c6-af7a5d221f06`. `cf` applies remotely by
  default, so always pass `--local` for local state; migration files default to `./migrations`.

## Repo Shape

- `src/pages/` is the app surface: home, projects, article routes, and the JSON API live here.
- `src/content/posts/` holds blog posts.
- `src/lib/syndication.ts` builds the XML feeds and sitemap; `src/lib/presentation.ts` holds the
  English and Spanish page strings, date/reading formatting, language colours and SVG mask helper.
- `src/lib/projects.ts` runs the GitHub projects service (`GitHubProjects`) that fetches featured
  repos and README content for the projects pages/API.
- `src/lib/marked.ts` renders post/README Markdown to HTML via `MarkdownRenderer`;
  `src/lib/post-images.ts` resolves Markdown `/uploads/...` images against `src/assets/uploads`
  using Astro's build-time image service (the Cloudflare adapter uses `imageService: "compile"`).
- `src/lib/posts.ts` provides post collection helpers, translation lookup and TOC heading extraction.
- `migrations/` contains the tracked D1 schema migrations for post interactions.
- `src/lib/interactions.ts` handles visitor cookies, consent checks, slug validation, JSON/error
  responses, comment input validation, and the `PostInteractions` D1 repository.
- `src/pages/api/likes/[key].ts` and `src/pages/api/posts/[slug]/comments.ts` implement likes/comments;
  `src/pages/api/engagement/consent.ts` clears the visitor cookie when consent is denied.
- `src/components/PostInteractions.astro` renders the discussion UI and
  `src/components/EngagementConsent.astro` renders the cookie prompt.
- `tests/unit/` contains Vitest/Workers tests; `tests/e2e/` contains focused Playwright tests.
  `vitest.config.ts` and `playwright.config.ts` hold their respective configuration.
- `keystatic.config.ts` is the content editor config; post content is stored in
  `src/content/posts/*`.
- `.agents/skills/social-banner/` is the banner toolchain: `SKILL.md` documents it, `template.html` and
  `template.css` hold the layout, `lib/` holds the target specs, phone/desktop view specs, font
  manifest, DOM sampler and SVG serialiser, and `build.mjs` produces the assets described by
  `banner.config.json`.

## Content Rules

- Blog posts use frontmatter with `title`, `description`, `date`, `lang`, optional `translationKey`,
  optional `tags`, and optional `is-preview`.
- `lang` is only `en` or `es`.
- Post images live in `src/assets/uploads/` (Keystatic writes them there) and are referenced in
  Markdown as `/uploads/<post-slug>/<file>`; do not put optimized post images in `public/`.
- All blog post text and content (`src/content/posts/*`) is licensed under CC BY-NC-SA 4.0; do not
  introduce content under a different license.
- If a post exists in both languages, both files must share the same `translationKey`.
- Legacy `/posts/[slug]` URLs redirect to `/{lang}/posts/[slug]`; `/blog` redirects to `/en/blog`.
- Routes are symmetrical per language: `/{lang}/posts/[slug]`, `/{lang}/blog`, `/{lang}/rss.xml`.
- `/rss.xml` is the aggregate feed: items carry `<dc:language>` and the channel omits `<language>`.
  The per-language feeds live at `/en/rss.xml` and `/es/rss.xml`.
- `pnpm run check` also runs `scripts/check-content.mjs`, which rejects a `translationKey` used
  twice in one language and invalid `lang`, `date`, or key shapes.

## Workflow Notes

- `pnpm run build` runs `astro sync`, `astro build`, then `cf workers types`. `@astrojs/cloudflare`
  v15 reads `cloudflare.config.ts` (Worker name, bindings, observability, compatibility) and emits
  Build Output under `.cloudflare/output/`; `dist/` is no longer used for the Worker. Keep bindings
  and Worker settings in `cloudflare.config.ts` rather than `package.json` or prose. `cf workers
  types` writes `.cloudflare/types/index.d.ts`, which is git-ignored and regenerated by `pnpm run
  check` on a clean checkout.
- The site targets Cloudflare Workers; `cloudflare.config.ts` disables `workers_dev` and
  `preview_urls` and declares the D1, KV and secret bindings. Deploy with `pnpm exec cf deploy` (or
  validate with `cf deploy --dry-run`).
- Post interactions use the D1 binding `DB` (`aster-interactions` in production). Local D1 state is
  stored under `.cloudflare/state/`, which is git-ignored; never commit, export, or import local test
  likes/comments into production. The production database must be created fresh and receive only
  the tracked migrations. The README documents initial setup and the full local/production
  migration workflow.
- Likes and comment submission require explicit cookie consent. The browser sends
  `X-Engagement-Consent: accepted`; the APIs reject likes and comment POSTs without it and only
  then create the HTTP-only `aster_visitor` cookie. Comment reads are public and cookie-free.
  Denying consent expires the cookie. Likes are unique per `(post_key, visitor_hash)`, where
  `post_key` is the post's `translationKey` or its id, so a translation pair shares one counter.
  Comments stay keyed by `post_slug`, keeping each language's thread separate. The visitor is
  anonymous and identified only by a hash of the cookie value.
- Add new D1 schema changes as new files in `migrations/`; do not edit a migration already applied
  to production. Apply migrations before deploying code that depends on them. Keep SQL in
  `src/lib/interactions.ts` so the Vitest suite can exercise it directly.
- The Vitest Workers suite applies migrations to isolated storage automatically; never point it at
  `.cloudflare/state/` or production. The Playwright suite mocks interaction API responses, so it is
  hermetic and does not write likes/comments. Its web server uses `--ignore-lock` because Astro can
  auto-background dev under agent environments.
- The `dev` branch is connected to a Worker Preview (`c7bf9c82bf6944e3b48b27e0d0e37336`) with
  `auto_build: false`; pushes to `dev` do not deploy. Trigger previews manually in the Cloudflare
  dashboard (Workers & Pages → `aster` → Previews → `dev` → Build) or with
  `cf builds previews create-build c7bf9c82bf6944e3b48b27e0d0e37336 --worker abb9fd5df8d3425885f38b796365b50b --branch dev`
  (preview URL: `https://dev-aster.davidvivarbogonez.workers.dev`). Preview runs use the
  `isPreview` branch of `cloudflare.config.ts` with the isolated `aster-interactions-dev` D1
  database (`51d49a6f-8410-4fdf-b490-9e58e76a35c6`) and `aster-session-dev` KV namespace; apply D1
  migrations to that database with `cf d1 migrations apply 51d49a6f-8410-4fdf-b490-9e58e76a35c6`.
  Production (`main`) still uses the production D1/KV and auto-deploys on push.
- The projects pages are prerendered. They read `GH_API` at build time through `import.meta.env`
  (Astro inlines it into the server bundle), while the runtime `/api/projects.json` route reads it
  from `cloudflare:workers` `env`. Cloudflare configures build and runtime secrets separately, so if the build
  cannot reach GitHub the prerender falls back to the deployed `/api/projects.json` for the project
  list and to `raw.githubusercontent.com` for READMEs.
- Formatting and linting are handled by Biome via `biome.json`: tab indentation, double quotes,
  semicolons as needed, and automatic import organization.
- `.cloudflare/types/index.d.ts` is generated by `cf workers types` and is git-ignored.
- `noUnusedVariables` and `noUnusedImports` are disabled for `.astro` files to avoid false positives
  in Astro templates.
- CI (`.github/workflows/ci.yml`) runs `pnpm exec biome ci .`, `pnpm run check`, the Vitest D1
  suite, and the Playwright suite on pushes to `main` and pull requests. It does not build, migrate
  production D1, or deploy; run those steps explicitly.
