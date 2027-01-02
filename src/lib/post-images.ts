import { getImage } from "astro:assets"
import type { ImageMetadata } from "astro"
import type { Tokens } from "marked"

// Keystatic writes post images under src/assets/uploads but references them in
// Markdown with clean /uploads/... paths. Glob the uploads eagerly so Vite gives
// us ImageMetadata (width/height/format) for every file at build time.
const uploads = import.meta.glob<{ default: ImageMetadata }>(
	"/src/assets/uploads/**/*.{png,jpg,jpeg,webp,avif,gif,svg}",
	{ eager: true }
)

const uploadAssets = new Map<string, ImageMetadata>()
for (const [path, module] of Object.entries(uploads)) {
	const key = path.replace(/^\/src\/assets\/uploads\//, "")
	if (module.default) uploadAssets.set(key, module.default)
}

// Screenshots and diagrams in the prose column need enough pixel density for
// small UI and monospace text on both 1x and HiDPI displays.
const MAX_IMAGE_WIDTH = 1600
const IMAGE_WIDTHS = [1280, 1600]
const IMAGE_SIZES = "(min-width: 1024px) 600px, 100vw"

function escapeAttribute(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/"/g, "&quot;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
}

function decodePath(href: string): string {
	const withoutQuery = href.split(/[?#]/, 1)[0] ?? href
	try {
		return decodeURIComponent(withoutQuery)
	} catch {
		return withoutQuery
	}
}

function resolveUpload(href: string): ImageMetadata | undefined {
	const path = decodePath(href)
	if (!path.startsWith("/uploads/")) return undefined
	return uploadAssets.get(path.slice("/uploads/".length))
}

function renderOriginalImage(
	meta: ImageMetadata,
	token: Tokens.Image,
	priority: boolean
): string {
	const title = token.title ? ` title="${escapeAttribute(token.title)}"` : ""
	const loading = priority
		? ` loading="eager" fetchpriority="high"`
		: ` loading="lazy"`
	return `<img src="${escapeAttribute(meta.src)}" alt="${escapeAttribute(token.text)}" width="${meta.width}" height="${meta.height}"${loading} decoding="async"${title}>`
}

async function renderOptimizedImage(
	meta: ImageMetadata,
	token: Tokens.Image,
	priority: boolean
): Promise<string> {
	const title = token.title ? ` title="${escapeAttribute(token.title)}"` : ""

	// Sharp cannot transform animated GIFs or SVGs without extra config; serve
	// the original asset (hashed by Vite) with dimensions and lazy loading.
	if (meta.format === "svg" || meta.format === "gif") {
		return renderOriginalImage(meta, token, priority)
	}

	const targetWidth = Math.min(meta.width, MAX_IMAGE_WIDTH)
	const widths = [
		...IMAGE_WIDTHS.filter((width) => width < targetWidth),
		targetWidth
	]
	const image = await getImage({
		src: meta,
		alt: token.text,
		width: targetWidth,
		widths,
		layout: "constrained",
		sizes: IMAGE_SIZES,
		format: "webp",
		quality: 90,
		priority
	})

	const attributes: string[] = []
	for (const [key, value] of Object.entries(image.attributes)) {
		if (value === undefined || value === null || value === false) continue
		attributes.push(`${key}="${escapeAttribute(String(value))}"`)
	}
	if (image.srcSet.values.length > 0) {
		attributes.push(`srcset="${escapeAttribute(image.srcSet.attribute)}"`)
	}
	attributes.push(`src="${escapeAttribute(image.src)}"`)
	if (title) attributes.push(title.trim())

	return `<img ${attributes.join(" ")}>`
}

/**
 * Image resolver for prerendered post pages: optimizes `/uploads/...` images
 * through Astro's build-time image service, and lets other images fall back to
 * the plain renderer.
 */
export async function resolvePostImage(
	token: Tokens.Image,
	priority: boolean
): Promise<string | undefined> {
	const meta = resolveUpload(token.href)
	if (!meta) {
		if (token.href.startsWith("/uploads/")) {
			console.warn(
				`[post-images] image "${token.href}" not found in src/assets/uploads; serving the original path`
			)
		}
		return undefined
	}

	try {
		return await renderOptimizedImage(meta, token, priority)
	} catch (error) {
		console.warn(
			`[post-images] failed to optimize "${token.href}"; serving the original asset`,
			error
		)
		return renderOriginalImage(meta, token, priority)
	}
}
