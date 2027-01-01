import { describe, expect, it } from "vitest"
import { markdownRenderer } from "../../src/lib/marked.ts"

describe("MarkdownRenderer tables", () => {
	it("renders Markdoc tables with a header row", async () => {
		const html = await markdownRenderer.render(`
{% table %}
- Channel
- Ecosystem Target
---
- **PyPI** (\`uv\`)
- [Python](https://pypi.org) users
{% /table %}
`)

		expect(html).toContain('<div class="table-wrapper"')
		expect(html).toContain(
			'<thead><tr><th scope="col">Channel</th><th scope="col">Ecosystem Target</th></tr></thead>'
		)
		expect(html).toContain(
			'<tbody><tr><td><strong>PyPI</strong> (<code class="shiki-inline">uv</code>)</td><td><a href="https://pypi.org">Python</a> users</td></tr></tbody>'
		)
		expect(html).not.toContain("{% table %}")
		expect(html).not.toContain("{% /table %}")
	})

	it("renders headerless Markdoc tables with a leading separator without an empty thead", async () => {
		const html = await markdownRenderer.render(`
{% table %}
---
- **Channel**
- **Target**
---
- **Nix Flakes**
- Declarative Linux / macOS setups
{% /table %}
`)

		expect(html).not.toContain("<thead>")
		expect(html).toContain(
			"<tbody><tr><td><strong>Channel</strong></td><td><strong>Target</strong></td></tr><tr><td><strong>Nix Flakes</strong></td><td>Declarative Linux / macOS setups</td></tr></tbody>"
		)
	})

	it("renders GFM pipe tables inside the same responsive wrapper", async () => {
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

	it("rewrites links inside Markdoc table cells", async () => {
		const html = await markdownRenderer.render(
			`{% table %}
- Link
---
- [Docs](docs/index.md)
{% /table %}`,
			{
				rewriteUrl: (href) =>
					href.startsWith("http") ? undefined : `https://example.test/${href}`
			}
		)

		expect(html).toContain('href="https://example.test/docs/index.md"')
	})

	it("leaves Markdoc table tags literal inside fenced code blocks", async () => {
		const html = await markdownRenderer.render(
			"```markdown\n{% table %}\n- A\n---\n- B\n{% /table %}\n```"
		)

		expect(html).not.toContain("<table")
		expect(html).toContain("{% table %}")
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
})
