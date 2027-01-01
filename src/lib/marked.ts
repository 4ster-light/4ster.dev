import {
	Marked,
	type RendererObject,
	type Token,
	type TokenizerExtension,
	type Tokens
} from "marked"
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

const MARKDOC_TABLE_RULE =
	/^[ \t]{0,3}\{%\s*table(?:\s[^%]*)?%\}[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]{0,3}\{%\s*\/table\s*%\}[ \t]*(?:\r?\n|$)/

function parseMarkdocTableRow(block: string): string[] {
	const cells: string[] = []
	for (const line of block.split(/\r?\n/)) {
		const itemMatch = line.match(/^[ \t]{0,3}[-*+](?:[ \t]+(.*)|[ \t]*)$/)
		if (itemMatch) {
			cells.push((itemMatch[1] ?? "").trim())
		} else if (cells.length > 0 && line.trim().length > 0) {
			cells[cells.length - 1] = `${cells[cells.length - 1]}\n${line.trim()}`
		}
	}
	return cells
}

// Keystatic uses Markdoc fields, so tables authored in the CMS are serialized
// with Markdoc `{% table %} ... {% /table %}` tags rather than GFM pipe tables.
// Tokenize them into standard Marked `table` tokens so URL rewriting, image
// resolution, inline code styling, and table rendering behave identically.
const markdocTableExtension: TokenizerExtension = {
	name: "markdocTable",
	level: "block",
	start(src) {
		return src.match(/\{%\s*table(?:\s[^%]*)?%\}/)?.index
	},
	tokenizer(src) {
		const match = MARKDOC_TABLE_RULE.exec(src)
		if (!match) return undefined

		const body = match[1].replace(/^(?:[ \t]*\r?\n)+|(?:[ \t]*\r?\n)+$/g, "")
		const sections = body.split(/^[ \t]{0,3}---+[ \t]*$/m)
		const headerTexts = parseMarkdocTableRow(sections[0] ?? "")
		const rowTexts = sections
			.slice(1)
			.map(parseMarkdocTableRow)
			.filter((cells) => cells.length > 0)

		if (headerTexts.length === 0 && rowTexts.length === 0) return undefined

		const columnCount = Math.max(
			headerTexts.length,
			...rowTexts.map((row) => row.length)
		)
		const align = Array<"center" | "left" | "right" | null>(columnCount).fill(
			null
		)
		const toCell = (text: string, header: boolean): Tokens.TableCell => ({
			text,
			tokens: this.lexer.inlineTokens(text),
			header,
			align: null
		})

		return {
			type: "table",
			raw: match[0],
			align,
			header: headerTexts.map((text) => toCell(text, true)),
			rows: rowTexts.map((row) => row.map((text) => toCell(text, false)))
		} satisfies Tokens.Table
	}
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
}

function renderPlainImage(token: Tokens.Image, priority = false): string {
	const alt = escapeHtml(token.text)
	const title = token.title ? ` title="${escapeHtml(token.title)}"` : ""
	const loading = priority
		? ` loading="eager" fetchpriority="high"`
		: ` loading="lazy"`
	return `<img src="${escapeHtml(token.href)}" alt="${alt}"${loading} decoding="async"${title}>`
}

function rewriteHtmlUrls(
	html: string,
	rewriteUrl: (href: string, kind: "link" | "image") => string | undefined
): string {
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

/** Class-based Markdown pipeline around Marked + Shiki; methods stay composable. */
export class MarkdownRenderer {
	constructor(private readonly highlighter: Highlighter) {}

	async render(
		markdown: string,
		options: {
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
		} = {}
	): Promise<string> {
		const imageHtml = new Map<string, string>()
		const marked = new Marked(gfmHeadingId(), {
			renderer: this.createRenderer(imageHtml),
			extensions: [markdocTableExtension]
		})
		const tokens = marked.lexer(markdown)
		if (options.rewriteUrl) rewriteTokenUrls(tokens, options.rewriteUrl)
		await this.preloadLanguages(tokens)
		await this.resolveImages(tokens, imageHtml, options.resolveImage)

		// Parsing from mutated tokens preserves URL rewrites; reset the heading
		// slugger that `parse()` would normally reset in its preprocess hook.
		resetHeadings()
		return marked.parser(tokens)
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
