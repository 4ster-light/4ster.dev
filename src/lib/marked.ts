import { Marked, type RendererObject, type Token, type Tokens } from "marked"
import markedAlert from "marked-alert"
import {
	getHeadingList,
	gfmHeadingId,
	resetHeadings
} from "marked-gfm-heading-id"
import {
	type BundledLanguage,
	bundledLanguages,
	createHighlighter,
	createJavaScriptRegexEngine,
	type Highlighter
} from "shiki"

export interface RenderedHeading {
	id: string
	level: number
	text: string
}

export interface RenderedMarkdown {
	html: string
	headings: RenderedHeading[]
}

export interface RenderOptions {
	/**
	 * Optional hook to replace the HTML for an image. Receives the first image
	 * in the document with `priority: true`. Return `undefined` to fall back to
	 * a plain lazy-loaded `<img>`.
	 */
	resolveImage?: (
		token: Tokens.Image,
		priority: boolean
	) => Promise<string | undefined> | string | undefined
	/**
	 * Optional hook to rewrite link/image destinations before rendering. Used
	 * for READMEs to resolve repo-relative paths against GitHub. Returning
	 * `undefined` leaves the URL unchanged.
	 */
	rewriteUrl?: (href: string, kind: "link" | "image") => string | undefined
}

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

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
}

function decodeHtmlEntities(value: string): string {
	return value.replace(
		/&(#(?:\d+)|#x[0-9a-f]+|amp|lt|gt|quot|apos);/gi,
		(match, entity: string) => {
			const lower = entity.toLowerCase()
			if (lower === "amp") return "&"
			if (lower === "lt") return "<"
			if (lower === "gt") return ">"
			if (lower === "quot") return '"'
			if (lower === "apos") return "'"
			if (lower.startsWith("#x")) {
				const code = Number.parseInt(lower.slice(2), 16)
				return Number.isNaN(code) ? match : String.fromCodePoint(code)
			}
			if (lower.startsWith("#")) {
				const code = Number.parseInt(lower.slice(1), 10)
				return Number.isNaN(code) ? match : String.fromCodePoint(code)
			}
			return match
		}
	)
}

function plainHeadingText(html: string): string {
	return decodeHtmlEntities(html.replace(/<[^>]*>/g, "")).trim()
}

function renderPlainImage(token: Tokens.Image, priority = false): string {
	const alt = escapeHtml(token.text)
	const title = token.title ? ` title="${escapeHtml(token.title)}"` : ""
	const loading = priority
		? ` loading="eager" fetchpriority="high"`
		: ` loading="lazy"`
	return `<img src="${escapeHtml(token.href)}" alt="${alt}"${loading} decoding="async"${title}>`
}

function rewriteSrcset(
	srcset: string,
	rewriteUrl: (href: string, kind: "link" | "image") => string | undefined
): string {
	let index = 0
	let changed = false
	let result = ""

	while (index < srcset.length) {
		const wsStart = index
		while (index < srcset.length && /\s/.test(srcset[index] ?? "")) index += 1
		result += srcset.slice(wsStart, index)
		if (index >= srcset.length) break

		const urlStart = index
		while (index < srcset.length && !/\s/.test(srcset[index] ?? "")) index += 1
		const rawToken = srcset.slice(urlStart, index)

		let url = rawToken
		let suffix = ""
		if (rawToken.endsWith(",")) {
			const trimmed = rawToken.replace(/,+$/, "")
			suffix = rawToken.slice(trimmed.length)
			url = trimmed
		} else {
			const descStart = index
			while (index < srcset.length && srcset[index] !== ",") index += 1
			if (index < srcset.length && srcset[index] === ",") index += 1
			suffix = srcset.slice(descStart, index)
		}

		const rewritten = url ? rewriteUrl(url, "image") : undefined
		if (rewritten) {
			changed = true
			result += rewritten + suffix
		} else {
			result += url + suffix
		}
	}

	return changed ? result : srcset
}

function rewriteHtmlUrls(
	html: string,
	rewriteUrl: (href: string, kind: "link" | "image") => string | undefined
): string {
	return html.replace(
		/\b(srcset|src|href)\s*=\s*("([^"]*)"|'([^']*)')/gi,
		(
			match,
			attribute: string,
			_quoted: string,
			doubleQuoted?: string,
			singleQuoted?: string
		) => {
			const value = doubleQuoted ?? singleQuoted ?? ""
			if (!value) return match
			const attr = attribute.toLowerCase()
			const rewritten =
				attr === "srcset"
					? rewriteSrcset(value, rewriteUrl)
					: rewriteUrl(value, attr === "src" ? "image" : "link")
			if (!rewritten || rewritten === value) return match
			const quote = doubleQuoted !== undefined ? '"' : "'"
			return `${attribute}=${quote}${rewritten}${quote}`
		}
	)
}

function rewriteTokenUrls(
	tokens: Token[],
	rewriteUrl: (href: string, kind: "link" | "image") => string | undefined
): void {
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

function normalizeHighlightedCode(html: string): string {
	// Shiki closes each line's span with a newline separator; strip the
	// newlines and inject line numbers as inline spans.
	const normalized = html.replace(
		/<\/span>\s*(?=<span class="line">)/g,
		"</span>"
	)
	let lineNumber = 0
	return normalized.replace(/<span class="line">/g, () => {
		lineNumber += 1
		return `<span class="line"><span class="line-number">${lineNumber}</span>`
	})
}

/** Class-based GFM Markdown pipeline around Marked + Shiki. */
export class MarkdownRenderer {
	constructor(private readonly highlighter: Highlighter) {}

	async render(markdown: string, options: RenderOptions = {}): Promise<string> {
		const { html } = await this.renderDocument(markdown, options)
		return html
	}

	async renderDocument(
		markdown: string,
		options: RenderOptions = {}
	): Promise<RenderedMarkdown> {
		const imageHtml = new Map<string, string>()
		const marked = new Marked(gfmHeadingId(), markedAlert(), {
			renderer: this.createRenderer(imageHtml)
		})
		const tokens = marked.lexer(markdown)
		if (marked.defaults.walkTokens) {
			marked.walkTokens(tokens, marked.defaults.walkTokens)
		}
		if (options.rewriteUrl) rewriteTokenUrls(tokens, options.rewriteUrl)
		await this.preloadLanguages(tokens)
		await this.resolveImages(tokens, imageHtml, options.resolveImage)

		// Parsing from mutated tokens preserves URL rewrites; reset the heading
		// slugger that `parse()` would normally reset in its preprocess hook.
		// Reset, parse, and collect synchronously so concurrent renders cannot
		// interleave on `marked-gfm-heading-id`'s shared heading list.
		resetHeadings()
		const html = marked.parser(tokens)
		const headings: RenderedHeading[] = getHeadingList().map((heading) => ({
			id: heading.id,
			level: heading.level,
			text: plainHeadingText(heading.text)
		}))
		return { html, headings }
	}

	private createRenderer(imageHtml: Map<string, string>): RendererObject {
		return {
			codespan: (token) =>
				`<code class="shiki-inline">${escapeHtml(token.text)}</code>`,
			code: (token) => this.renderCode(token),
			image: (token) => imageHtml.get(token.href) ?? renderPlainImage(token),
			table(token) {
				const renderCell = (cell: Tokens.TableCell): string => {
					const tag = cell.header ? "th" : "td"
					const scope = cell.header ? ' scope="col"' : ""
					const align = cell.align ? ` style="text-align:${cell.align}"` : ""
					return `<${tag}${scope}${align}>${this.parser.parseInline(cell.tokens)}</${tag}>`
				}
				const head =
					token.header.length > 0
						? `<thead><tr>${token.header.map(renderCell).join("")}</tr></thead>`
						: ""
				const body =
					token.rows.length > 0
						? `<tbody>${token.rows
								.map((row) => `<tr>${row.map(renderCell).join("")}</tr>`)
								.join("")}</tbody>`
						: ""
				return `<div class="table-wrapper" tabindex="0" role="region" aria-label="Table"><table>${head}${body}</table></div>\n`
			}
		}
	}

	private renderCode(token: Tokens.Code): string {
		const code = token.text.replace(/^\n+|\n+$/g, "")
		let html: string
		try {
			html = this.highlight(code, token.lang)
		} catch (_error) {
			// Unknown language or highlighter failure: fall back to plaintext so
			// the block keeps its styling instead of degrading to a bare <pre>.
			html = this.highlight(code)
		}
		return `<div class="shiki-wrapper">${normalizeHighlightedCode(html)}</div>\n`
	}

	private highlight(code: string, lang?: string): string {
		return this.highlighter.codeToHtml(code, {
			lang: langId(lang) ?? "plaintext",
			theme: "vitesse-dark"
		})
	}

	// Marked does not await async renderers, so languages are loaded in an async
	// prepass before parsing (a no-op when they are already loaded).
	private async preloadLanguages(tokens: Token[]): Promise<void> {
		const langs = new Set<BundledLanguage>()
		walkTokens(tokens, (token) => {
			if (token.type === "code") {
				const id = langId((token as Tokens.Code).lang)
				if (id) langs.add(id)
			}
		})
		await Promise.all(
			[...langs].map((lang) =>
				this.highlighter.getLoadedLanguages().includes(lang)
					? Promise.resolve()
					: this.highlighter.loadLanguage(lang)
			)
		)
	}

	private async resolveImages(
		tokens: Token[],
		imageHtml: Map<string, string>,
		resolveImage?: (
			token: Tokens.Image,
			priority: boolean
		) => Promise<string | undefined> | string | undefined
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
}

export const markdownRenderer = new MarkdownRenderer(shiki)
