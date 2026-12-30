import type { Lang } from "./site.ts"

export interface SearchDocument {
	slug: string
	lang: Lang
	title: string
	description: string
	tags: string[]
	normalizedTags: string[]
	date: string
}

export interface TagCount {
	/** Normalized key used for case- and diacritic-insensitive matching. */
	key: string
	/** Display label preserved from post frontmatter. */
	label: string
	count: number
}

export interface SearchFilter {
	query?: string
	tags?: string[]
}

export interface HighlightSegment {
	text: string
	matched: boolean
}

export interface SearchablePostInput {
	id: string
	data: {
		title: string
		description: string
		date: Date
		lang: Lang
		tags?: string[]
	}
}

/**
 * Normalizes text for bilingual (EN/ES) matching by folding case, stripping
 * combining diacritics (e.g. `programación` → `programacion`), and collapsing
 * whitespace.
 */
export function normalizeText(value: string): string {
	return value
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase()
		.replace(/\s+/g, " ")
		.trim()
}

export function tokenizeQuery(query: string): string[] {
	const normalized = normalizeText(query)
	if (!normalized) return []
	return [...new Set(normalized.split(" ").filter(Boolean))]
}

export function normalizePostTags(tags?: string[]): {
	tags: string[]
	normalizedTags: string[]
} {
	const cleanTags: string[] = []
	const normalizedTags: string[] = []
	const seen = new Set<string>()

	for (const raw of tags ?? []) {
		const trimmed = raw.trim()
		const key = normalizeText(trimmed)
		if (!key || seen.has(key)) continue
		seen.add(key)
		cleanTags.push(trimmed)
		normalizedTags.push(key)
	}

	return { tags: cleanTags, normalizedTags }
}

export function toSearchDocument(post: SearchablePostInput): SearchDocument {
	const { tags, normalizedTags } = normalizePostTags(post.data.tags)
	return {
		slug: post.id,
		lang: post.data.lang,
		title: post.data.title,
		description: post.data.description,
		tags,
		normalizedTags,
		date: post.data.date.toISOString()
	}
}

export function extractTagCounts(
	posts: ReadonlyArray<{ data: { tags?: string[] } }>
): TagCount[] {
	const map = new Map<string, TagCount>()

	for (const post of posts) {
		const { tags, normalizedTags } = normalizePostTags(post.data.tags)
		for (let index = 0; index < normalizedTags.length; index++) {
			const key = normalizedTags[index]
			const label = tags[index]
			const existing = map.get(key)
			if (existing) {
				existing.count += 1
			} else {
				map.set(key, { key, label, count: 1 })
			}
		}
	}

	return [...map.values()].sort(
		(a, b) => b.count - a.count || a.label.localeCompare(b.label)
	)
}

function scoreDocument(
	doc: SearchDocument,
	tokens: string[],
	fullPhrase: string
): number {
	const title = normalizeText(doc.title)
	const description = normalizeText(doc.description)
	const tags = doc.normalizedTags

	let total = 0

	for (const token of tokens) {
		let tokenScore = 0

		if (
			title === token ||
			title.startsWith(token) ||
			title.includes(` ${token}`)
		) {
			tokenScore += 12
		} else if (title.includes(token)) {
			tokenScore += 8
		}

		if (tags.some((tag) => tag === token)) {
			tokenScore += 9
		} else if (tags.some((tag) => tag.includes(token))) {
			tokenScore += 5
		}

		if (description.includes(token)) {
			tokenScore += 4
		}

		if (tokenScore === 0) return 0
		total += tokenScore
	}

	if (tokens.length > 1 && fullPhrase) {
		if (title.includes(fullPhrase)) total += 10
		else if (description.includes(fullPhrase)) total += 4
	}

	return total
}

/**
 * Filters and ranks search documents over title, tags, and description.
 *
 * - Multiple selected tags use OR semantics (a post matches if it carries any
 *   selected tag).
 * - Multi-word keyword queries use AND semantics across tokens, ranked by
 *   weighted field relevance (title > tags > description).
 * - When both tags and keywords are provided, posts must satisfy both.
 */
export function searchDocuments(
	documents: readonly SearchDocument[],
	filter: SearchFilter
): SearchDocument[] {
	const selectedTags = [
		...new Set((filter.tags ?? []).map(normalizeText).filter(Boolean))
	]
	const tagFiltered =
		selectedTags.length > 0
			? documents.filter((doc) =>
					selectedTags.some((tag) => doc.normalizedTags.includes(tag))
				)
			: [...documents]

	const fullPhrase = normalizeText(filter.query ?? "")
	const tokens = tokenizeQuery(fullPhrase)

	if (tokens.length === 0) {
		return tagFiltered.sort((a, b) => b.date.localeCompare(a.date))
	}

	const scored: Array<{ doc: SearchDocument; score: number }> = []
	for (const doc of tagFiltered) {
		const score = scoreDocument(doc, tokens, fullPhrase)
		if (score > 0) scored.push({ doc, score })
	}

	scored.sort(
		(a, b) => b.score - a.score || b.doc.date.localeCompare(a.doc.date)
	)
	return scored.map((entry) => entry.doc)
}

/**
 * Splits `text` into matched and unmatched segments for accent- and
 * case-insensitive highlighting without mutating original characters.
 */
export function highlightSegments(
	text: string,
	tokens: readonly string[]
): HighlightSegment[] {
	if (!text) return []

	const normalizedTokens = [
		...new Set(tokens.map(normalizeText).filter(Boolean))
	]
	if (normalizedTokens.length === 0) {
		return [{ text, matched: false }]
	}

	const normChars: string[] = []
	const origStarts: number[] = []
	const origEnds: number[] = []

	for (let index = 0; index < text.length; ) {
		const codePoint = text.codePointAt(index)
		const charLen = codePoint !== undefined && codePoint > 0xffff ? 2 : 1
		const rawChar = text.slice(index, index + charLen)
		const folded = rawChar
			.normalize("NFD")
			.replace(/\p{Diacritic}/gu, "")
			.toLowerCase()

		if (!folded) {
			if (origEnds.length > 0) {
				origEnds[origEnds.length - 1] = index + charLen
			}
		} else {
			for (const ch of folded) {
				normChars.push(ch)
				origStarts.push(index)
				origEnds.push(index + charLen)
			}
		}

		index += charLen
	}

	const normalized = normChars.join("")
	const ranges: Array<[number, number]> = []

	for (const token of normalizedTokens) {
		let offset = 0
		while (offset <= normalized.length - token.length) {
			const matchIndex = normalized.indexOf(token, offset)
			if (matchIndex === -1) break
			const start = origStarts[matchIndex]
			const end = origEnds[matchIndex + token.length - 1]
			if (start !== undefined && end !== undefined) {
				ranges.push([start, end])
			}
			offset = matchIndex + token.length
		}
	}

	if (ranges.length === 0) {
		return [{ text, matched: false }]
	}

	ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1])
	const merged: Array<[number, number]> = [ranges[0]]
	for (let index = 1; index < ranges.length; index++) {
		const [start, end] = ranges[index]
		const last = merged[merged.length - 1]
		if (start <= last[1]) {
			last[1] = Math.max(last[1], end)
		} else {
			merged.push([start, end])
		}
	}

	const segments: HighlightSegment[] = []
	let cursor = 0
	for (const [start, end] of merged) {
		if (start > cursor) {
			segments.push({ text: text.slice(cursor, start), matched: false })
		}
		segments.push({ text: text.slice(start, end), matched: true })
		cursor = end
	}
	if (cursor < text.length) {
		segments.push({ text: text.slice(cursor), matched: false })
	}

	return segments
}
