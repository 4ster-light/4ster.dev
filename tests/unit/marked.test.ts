import { describe, expect, it } from "vitest"
import { markdownRenderer } from "../../src/lib/marked.ts"
import { tocHeadings } from "../../src/lib/posts.ts"

describe("MarkdownRenderer", () => {
	it("renders GFM pipe tables inside a responsive wrapper", async () => {
		const html = await markdownRenderer.render(`
| Name | Value |
| :--- | ---: |
| Alpha | \`1\` |
`)

		expect(html).toContain('<div class="table-wrapper"')
		expect(html).toContain('<th scope="col" style="text-align:left">Name</th>')
		expect(html).toContain(
			'<th scope="col" style="text-align:right">Value</th>'
		)
		expect(html).toContain(
			'<td style="text-align:right"><code class="shiki-inline">1</code></td>'
		)
	})

	it("rewrites links inside table cells and HTML srcset attributes", async () => {
		const rewriteUrl = (href: string) =>
			href.startsWith("http") ? undefined : `https://example.test/${href}`

		const html = await markdownRenderer.render(
			`
| Link |
| --- |
| [Docs](docs/index.md) |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/dark.svg 1x, docs/dark@2x.svg 2x">
  <source srcset="https://cdn.example.com/w_100,q_80/img.png 2x">
  <img src="docs/light.svg" alt="Logo">
</picture>
`,
			{ rewriteUrl }
		)

		expect(html).toContain('href="https://example.test/docs/index.md"')
		expect(html).toContain(
			'srcset="https://example.test/docs/dark.svg 1x, https://example.test/docs/dark@2x.svg 2x"'
		)
		expect(html).toContain(
			'srcset="https://cdn.example.com/w_100,q_80/img.png 2x"'
		)
		expect(html).toContain('src="https://example.test/docs/light.svg"')
	})

	it("renders GitHub-style alerts for all five variants", async () => {
		const variants = [
			["NOTE", "note", "Note"],
			["TIP", "tip", "Tip"],
			["IMPORTANT", "important", "Important"],
			["WARNING", "warning", "Warning"],
			["CAUTION", "caution", "Caution"]
		] as const

		for (const [marker, variant, title] of variants) {
			const html = await markdownRenderer.render(
				`> [!${marker}]\n> Useful **${variant}** info with [docs](guide.md).`,
				{
					rewriteUrl: (href) => `https://example.test/${href}`
				}
			)

			expect(html).toContain(
				`<div class="markdown-alert markdown-alert-${variant}">`
			)
			expect(html).toContain('<p class="markdown-alert-title">')
			expect(html).toContain(`${title}</p>`)
			expect(html).toContain(`<strong>${variant}</strong>`)
			expect(html).toContain('href="https://example.test/guide.md"')
			expect(html).not.toContain(`[!${marker}]`)
		}
	})

	it("keeps regular blockquotes and fenced code alert markers untouched", async () => {
		const html = await markdownRenderer.render(`
> Plain quote without an alert marker.

\`\`\`markdown
> [!NOTE]
> Literal inside code fence.
\`\`\`
`)

		expect(html).toContain("<blockquote>")
		expect(html).not.toContain("markdown-alert")
		expect(html.replace(/<[^>]*>/g, "")).toContain("[!NOTE]")
	})

	it("returns TOC headings with exact gfmHeadingId slugs including accents and duplicates", async () => {
		const { html, headings } = await markdownRenderer.renderDocument(`
# Title

## ¿Qué es un evaluador lógico?

### 1. Concepto

### 1. Concepto

#### \`foo\` & \`<bar>\`

##### Too deep
`)

		const items = tocHeadings(headings)
		expect(items).toEqual([
			{
				depth: 2,
				slug: "qué-es-un-evaluador-lógico",
				text: "¿Qué es un evaluador lógico?"
			},
			{ depth: 3, slug: "1-concepto", text: "1. Concepto" },
			{ depth: 3, slug: "1-concepto-1", text: "1. Concepto" },
			{ depth: 4, slug: "foo--bar", text: "foo & <bar>" }
		])

		for (const item of items) {
			expect(html).toContain(`id="${item.slug}"`)
		}
	})

	it("escapes raw HTML inside inline code spans", async () => {
		const html = await markdownRenderer.render(
			'Raw `<a href="quickstart.md">` and `<div class="actions">` and `/proc/<pid>/cmdline` and `a & b`.'
		)

		expect(html).toContain(
			'<code class="shiki-inline">&lt;a href=&quot;quickstart.md&quot;&gt;</code>'
		)
		expect(html).toContain(
			'<code class="shiki-inline">&lt;div class=&quot;actions&quot;&gt;</code>'
		)
		expect(html).toContain(
			'<code class="shiki-inline">/proc/&lt;pid&gt;/cmdline</code>'
		)
		expect(html).toContain('<code class="shiki-inline">a &amp; b</code>')
		expect(html).not.toContain('<a href="quickstart.md">')
	})

	it("pairs standalone images with following italic captions into semantic figures", async () => {
		const html = await markdownRenderer.render(
			`
![Architecture diagram](/uploads/post/diagram.webp)

*Caption with [a link](https://example.test) and \`code\`*

![Uncaptioned image](/uploads/post/plain.webp)

Regular paragraph afterwards.
`,
			{ figureCaptions: true }
		)

		expect(html).toContain("<figure><img")
		expect(html).toContain('alt="Architecture diagram"')
		expect(html).toContain(
			'<figcaption>Caption with <a href="https://example.test">a link</a> and <code class="shiki-inline">code</code></figcaption></figure>'
		)
		expect(html).toContain('<p><img src="/uploads/post/plain.webp"')
		expect(html).toContain("<p>Regular paragraph afterwards.</p>")
	})

	it("renders #source-N links as superscript citations and collects backlink IDs", async () => {
		const { html, citations } = await markdownRenderer.renderDocument(
			"MCP relies on OAuth [1](#source-1) and hardened defaults [2](#source-2), revisited here [1](#source-1). Regular [link](https://example.test).",
			{
				sourceCitations: true,
				citationLabel: (n) => `Fuente ${n}`
			}
		)

		expect(citations).toEqual({
			1: ["cite-1-1", "cite-1-2"],
			2: ["cite-2-1"]
		})
		expect(html).toContain(
			'<sup class="source-ref"><a id="cite-1-1" href="#source-1" aria-label="Fuente 1">[1]</a></sup>'
		)
		expect(html).toContain(
			'<sup class="source-ref"><a id="cite-2-1" href="#source-2" aria-label="Fuente 2">[2]</a></sup>'
		)
		expect(html).toContain(
			'<sup class="source-ref"><a id="cite-1-2" href="#source-1" aria-label="Fuente 1">[1]</a></sup>'
		)
		expect(html).toContain('<a href="https://example.test">link</a>')
	})
})
