import type { Lang } from "./site.ts"

/** Escapes the five XML entities that can appear in text content or attributes. */
const escapeXml = (value: string): string =>
	value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&apos;")

/** XML payloads (feeds and sitemaps) share one response shape. */
export function xmlResponse(body: string): Response {
	return new Response(body, {
		headers: {
			"Content-Type": "application/xml; charset=utf-8",
			"Cache-Control": "public, max-age=3600"
		}
	})
}

export interface FeedPost {
	id: string
	title: string
	description: string
	date: Date
	lang: Lang
	tags?: string[]
}

const byDateDesc = (a: FeedPost, b: FeedPost) =>
	b.date.valueOf() - a.date.valueOf()

function renderItem(post: FeedPost, siteUrl: string): string {
	const url = `${siteUrl}/${post.lang}/posts/${post.id}`
	const categories = (post.tags ?? []).map(
		(tag) => `      <category>${escapeXml(tag)}</category>`
	)

	return [
		"    <item>",
		`      <title>${escapeXml(post.title)}</title>`,
		`      <link>${escapeXml(url)}</link>`,
		`      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
		`      <description>${escapeXml(post.description)}</description>`,
		`      <pubDate>${post.date.toUTCString()}</pubDate>`,
		`      <dc:language>${post.lang}</dc:language>`,
		...categories,
		"    </item>"
	].join("\n")
}

/**
 * Builds an RSS 2.0 feed. RSS 2.0 only defines a channel level `<language>`,
 * so every item also carries `<dc:language>` and the combined channel omits
 * the element instead of claiming one language.
 */
export function buildRssFeed({
	posts,
	lang,
	siteUrl,
	selfHref,
	title,
	description,
	alternates = []
}: {
	posts: FeedPost[]
	/** Undefined builds the combined feed, which carries per-item languages. */
	lang?: Lang
	siteUrl: string
	/** Absolute URL of this feed, used by `atom:link rel="self"`. */
	selfHref: string
	title: string
	description: string
	alternates?: { href: string; title: string; lang?: Lang }[]
}): string {
	const items = [...posts]
		.sort(byDateDesc)
		.map((post) => renderItem(post, siteUrl))
	const alternateLinks = alternates.map((alternate) => {
		const hreflang = alternate.lang ? ` hreflang="${alternate.lang}"` : ""
		return `    <atom:link href="${escapeXml(alternate.href)}" rel="alternate" type="application/rss+xml" title="${escapeXml(alternate.title)}"${hreflang} />`
	})

	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">',
		"  <channel>",
		`    <title>${escapeXml(title)}</title>`,
		`    <link>${escapeXml(siteUrl)}</link>`,
		`    <atom:link href="${escapeXml(selfHref)}" rel="self" type="application/rss+xml" />`,
		`    <description>${escapeXml(description)}</description>`,
		...(lang ? [`    <language>${lang}</language>`] : []),
		...alternateLinks,
		...items,
		"  </channel>",
		"</rss>",
		""
	].join("\n")
}

export interface SitemapEntry {
	url: string
	lastmod?: string
	alternates?: { lang: Lang | "x-default"; href: string }[]
}

function renderUrl(entry: SitemapEntry): string {
	const lines = ["  <url>", `    <loc>${escapeXml(entry.url)}</loc>`]

	if (entry.lastmod) {
		lines.push(`    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`)
	}
	for (const alternate of entry.alternates ?? []) {
		lines.push(
			`    <xhtml:link rel="alternate" hreflang="${alternate.lang}" href="${escapeXml(alternate.href)}" />`
		)
	}

	lines.push("  </url>")
	return lines.join("\n")
}

export function buildSitemap(entries: SitemapEntry[]): string {
	const urls = entries.map(renderUrl)

	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
		...urls,
		"</urlset>",
		""
	].join("\n")
}
