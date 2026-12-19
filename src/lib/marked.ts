import { Marked, type RendererObject, type Token, type Tokens } from "marked"
import { gfmHeadingId, resetHeadings } from "marked-gfm-heading-id"
import {
	type BundledLanguage,
	bundledLanguages,
	createHighlighter,
	createJavaScriptRegexEngine,
	type Highlighter
} from "shiki"

// Shiki highlighter singleton. Only `plaintext` is preloaded; every other
// language is lazy-loaded on demand from shiki's bundled grammars, so any
// non-esoteric fenced language works without maintaining a fixed list.
// The JavaScript regex engine is used because the Oniguruma WASM engine
// cannot instantiate inside Cloudflare Workers (WASM codegen disallowed).
const shiki = await createHighlighter({
	themes: ["vitesse-dark"],
	langs: ["plaintext"],
	engine: createJavaScriptRegexEngine({ forgiving: true })
})

function walkTokens(
	tokens: Token[],
	visit: (token: Tokens.Generic) => void
): void {
	for (const token of tokens) {
		visit(token as Tokens.Generic)
		const record = token as Record<string, unknown>
		for (const key of ["tokens", "items", "header"] as const) {
			const nested = record[key]
			if (Array.isArray(nested)) walkTokens(nested as Token[], visit)
		}
		if (Array.isArray(record.rows)) {
			for (const row of record.rows) {
				if (Array.isArray(row)) walkTokens(row as Token[], visit)
			}
		}
	}
}

function langId(lang?: string): BundledLanguage | undefined {
	// `token.lang` is the full info string (e.g. `toml title="x"`); shiki only
	// accepts the first word, and unknown languages must fall back to plaintext.
	const id = (lang ?? "").trim().split(/\s+/)[0]?.toLowerCase()
	return id && id in bundledLanguages ? (id as BundledLanguage) : undefined
}

// Marked does not await async renderers, so languages are loaded in an async
// prepass before parsing (a no-op when they are already loaded).
async function preloadHighlightLanguages(tokens: Token[]): Promise<void> {
	const langs = new Set<BundledLanguage>()
	walkTokens(tokens, (token) => {
		if (token.type === "code") {
			const id = langId((token as Tokens.Code).lang)
			if (id) langs.add(id)
		}
	})
	await Promise.all(
		[...langs].map((lang) =>
			shiki.getLoadedLanguages().includes(lang)
				? Promise.resolve()
				: shiki.loadLanguage(lang)
		)
	)
}

function highlight(
	highlighter: Highlighter,
	code: string,
	lang?: string
): string {
	return highlighter.codeToHtml(code, {
		lang: langId(lang) ?? "plaintext",
		theme: "vitesse-dark"
	})
}

function escapeAttribute(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/"/g, "&quot;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
}

function renderPlainImage(token: Tokens.Image, priority = false): string {
	const alt = escapeAttribute(token.text)
	const title = token.title ? ` title="${escapeAttribute(token.title)}"` : ""
	const loading = priority
		? ` loading="eager" fetchpriority="high"`
		: ` loading="lazy"`
	return `<img src="${escapeAttribute(token.href)}" alt="${alt}"${loading} decoding="async"${title}>`
}

export type ResolveImage = (
	token: Tokens.Image,
	priority: boolean
) => Promise<string | undefined> | string | undefined

export type RewriteUrl = (
	href: string,
	kind: "link" | "image"
) => string | undefined

export interface RenderMarkdownOptions {
	/**
	 * Optional hook to replace the HTML for an image. Receives the first image
	 * in the document with `priority: true`. Return `undefined` to fall back to
	 * a plain lazy-loaded `<img>`.
	 */
	resolveImage?: ResolveImage
	/**
	 * Optional hook to rewrite link/image destinations before rendering. Used
	 * for READMEs to resolve repo-relative paths against GitHub. Returning
	 * `undefined` leaves the URL unchanged.
	 */
	rewriteUrl?: RewriteUrl
}

function rewriteHtmlUrls(html: string, rewriteUrl: RewriteUrl): string {
	return html.replace(
		/\b(src|href)\s*=\s*("([^"]*)"|'([^']*)')/gi,
		(
			match,
			attribute: string,
			_quoted: string,
			doubleQuoted?: string,
			singleQuoted?: string
		) => {
			const value = doubleQuoted ?? singleQuoted ?? ""
			if (!value) return match
			const rewritten = rewriteUrl(
				value,
				attribute.toLowerCase() === "src" ? "image" : "link"
			)
			if (!rewritten) return match
			const quote = doubleQuoted !== undefined ? '"' : "'"
			return `${attribute}=${quote}${rewritten}${quote}`
		}
	)
}

function rewriteTokenUrls(tokens: Token[], rewriteUrl: RewriteUrl): void {
	walkTokens(tokens, (token) => {
		if (token.type === "link" || token.type === "image") {
			const link = token as Tokens.Link | Tokens.Image
			const rewritten = rewriteUrl(link.href, token.type)
			if (rewritten) link.href = rewritten
		} else if (token.type === "html") {
			const html = token as Tokens.HTML
			html.text = rewriteHtmlUrls(html.text, rewriteUrl)
		}
	})
}

async function resolveImages(
	tokens: Token[],
	imageHtml: Map<string, string>,
	resolveImage?: ResolveImage
): Promise<void> {
	const imageTokens: Tokens.Image[] = []
	walkTokens(tokens, (token) => {
		if (token.type === "image") imageTokens.push(token as Tokens.Image)
	})

	let first = true
	for (const token of imageTokens) {
		if (imageHtml.has(token.href)) continue
		const priority = first
		first = false

		const resolved = resolveImage
			? await resolveImage(token, priority)
			: undefined
		imageHtml.set(token.href, resolved ?? renderPlainImage(token, priority))
	}
}

const baseRenderer = {
	codespan(token) {
		return `<code class="shiki-inline">${token.text}</code>`
	},
	code(token) {
		const code = token.text.replace(/^\n+|\n+$/g, "")
		let html: string
		try {
			html = highlight(shiki, code, token.lang)
		} catch (_error) {
			// Unknown language or highlighter failure: fall back to plaintext so
			// the block keeps its styling instead of degrading to a bare <pre>.
			html = highlight(shiki, code)
		}

		// Shiki closes each line's span with a newline separator; strip the
		// newlines and inject line numbers as inline spans.
		const normalized = html.replace(
			/<\/span>\s*(?=<span class="line">)/g,
			"</span>"
		)

		let lineNumber = 0
		const highlighted = normalized.replace(/<span class="line">/g, () => {
			lineNumber += 1
			return `<span class="line"><span class="line-number">${lineNumber}</span>`
		})

		return `<div class="shiki-wrapper">${highlighted}</div>\n`
	}
} satisfies RendererObject

/**
 * Renders Markdown to HTML. Shiki languages are preloaded before parsing and
 * images are lazily loaded/decoded by default; callers can supply a
 * `resolveImage` hook to optimize local images (see `post-images.ts`).
 */
export async function renderMarkdown(
	markdown: string,
	options: RenderMarkdownOptions = {}
): Promise<string> {
	const imageHtml = new Map<string, string>()
	const marked = new Marked(gfmHeadingId(), {
		renderer: {
			...baseRenderer,
			image(token) {
				return imageHtml.get(token.href) ?? renderPlainImage(token)
			}
		}
	})

	const tokens = marked.lexer(markdown)
	if (options.rewriteUrl) rewriteTokenUrls(tokens, options.rewriteUrl)
	await preloadHighlightLanguages(tokens)
	await resolveImages(tokens, imageHtml, options.resolveImage)

	// Parsing from mutated tokens preserves URL rewrites; reset the heading
	// slugger that `parse()` would normally reset in its preprocess hook.
	resetHeadings()
	return marked.parser(tokens)
}
