import { describe, expect, it } from "vitest"
import { resolveReadmeUrl } from "../../src/lib/projects.ts"

const resolve = (href: string, kind: "link" | "image") =>
	resolveReadmeUrl("4ster-light", "perlin", href, kind)

describe("resolveReadmeUrl", () => {
	it("resolves relative images to raw.githubusercontent.com", () => {
		expect(resolve("./img/Showcase.png", "image")).toBe(
			"https://raw.githubusercontent.com/4ster-light/perlin/HEAD/img/Showcase.png"
		)
		expect(resolve("docs/screenshot.png", "image")).toBe(
			"https://raw.githubusercontent.com/4ster-light/perlin/HEAD/docs/screenshot.png"
		)
	})

	it("resolves relative links to the GitHub blob view", () => {
		expect(resolve("LICENSE", "link")).toBe(
			"https://github.com/4ster-light/perlin/blob/HEAD/LICENSE"
		)
		expect(resolve("crates/web", "link")).toBe(
			"https://github.com/4ster-light/perlin/blob/HEAD/crates/web"
		)
	})

	it("preserves query strings and fragments on relative paths", () => {
		expect(resolve("docs/guide.md#usage", "link")).toBe(
			"https://github.com/4ster-light/perlin/blob/HEAD/docs/guide.md#usage"
		)
		expect(resolve("./img/map.png?raw=true", "image")).toBe(
			"https://raw.githubusercontent.com/4ster-light/perlin/HEAD/img/map.png?raw=true"
		)
	})

	it("leaves anchors, absolute URLs and empty values unchanged", () => {
		for (const href of [
			"#installation",
			"https://example.test/x",
			"//example.test/x",
			"mailto:hi@example.test",
			"?tab=readme",
			""
		]) {
			expect(resolve(href, "link")).toBeUndefined()
			expect(resolve(href, "image")).toBeUndefined()
		}
	})
})
