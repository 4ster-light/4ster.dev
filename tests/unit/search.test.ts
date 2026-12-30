import { describe, expect, it } from "vitest"
import {
	extractTagCounts,
	highlightSegments,
	normalizeText,
	type SearchDocument,
	searchDocuments,
	toSearchDocument
} from "../../src/lib/search.ts"

const makeDoc = (overrides: Partial<SearchDocument> = {}): SearchDocument => {
	const tags = overrides.tags ?? ["python"]
	return {
		slug: "sample-post",
		lang: "en",
		title: "Sample Post",
		description: "A short description",
		tags,
		normalizedTags: overrides.normalizedTags ?? tags.map(normalizeText),
		date: "2026-01-10T00:00:00.000Z",
		...overrides
	}
}

describe("normalizeText", () => {
	it("lowercases, strips diacritics, and collapses whitespace", () => {
		expect(normalizeText("  Programación   y   Árboles  ")).toBe(
			"programacion y arboles"
		)
		expect(normalizeText("Evaluador Lógico: Ñandú & Ümlaut")).toBe(
			"evaluador logico: nandu & umlaut"
		)
	})
})

describe("extractTagCounts", () => {
	it("counts unique tags per post, merges case/diacritic variants, and sorts by count then label", () => {
		const counts = extractTagCounts([
			{ data: { tags: ["python", "Python", "intérprete"] } },
			{ data: { tags: ["interprete", "rust"] } },
			{ data: { tags: ["rust", "cli"] } },
			{ data: { tags: [] } }
		])

		expect(counts).toEqual([
			{ key: "interprete", label: "intérprete", count: 2 },
			{ key: "rust", label: "rust", count: 2 },
			{ key: "cli", label: "cli", count: 1 },
			{ key: "python", label: "python", count: 1 }
		])
	})
})

describe("toSearchDocument", () => {
	it("builds a lean metadata-only search document without body content", () => {
		const doc = toSearchDocument({
			id: "introduccion-a-los-interpretes",
			data: {
				title: "Una introducción a los intérpretes",
				description: "Tutorial sobre intérpretes",
				date: new Date("2025-08-16T00:00:00Z"),
				lang: "es",
				tags: ["intérprete", " Python ", "python"]
			}
		})

		expect(doc).toEqual({
			slug: "introduccion-a-los-interpretes",
			lang: "es",
			title: "Una introducción a los intérpretes",
			description: "Tutorial sobre intérpretes",
			tags: ["intérprete", "Python"],
			normalizedTags: ["interprete", "python"],
			date: "2025-08-16T00:00:00.000Z"
		})
	})
})

describe("searchDocuments", () => {
	const docs: SearchDocument[] = [
		makeDoc({
			slug: "description-match",
			title: "Logic evaluator",
			description: "Build a small interpreter step by step",
			tags: ["tutorial"],
			date: "2026-05-01T00:00:00.000Z"
		}),
		makeDoc({
			slug: "tag-match",
			title: "Weekend notes",
			description: "Building a lexer",
			tags: ["interpreter", "personal"],
			date: "2026-04-01T00:00:00.000Z"
		}),
		makeDoc({
			slug: "title-match",
			title: "Introduction to Interpreters",
			description: "An overview of parsing",
			tags: ["python"],
			date: "2026-03-01T00:00:00.000Z"
		}),
		makeDoc({
			slug: "spanish-post",
			lang: "es",
			title: "Programación y evaluador lógico",
			description: "Cómo escribir un intérprete",
			tags: ["programación", "intérprete"],
			date: "2026-02-01T00:00:00.000Z"
		})
	]

	it("returns all documents sorted newest-first when no filters are active", () => {
		const results = searchDocuments(docs, {})
		expect(results.map((doc) => doc.slug)).toEqual([
			"description-match",
			"tag-match",
			"title-match",
			"spanish-post"
		])
	})

	it("ranks title matches above tag and description matches", () => {
		const results = searchDocuments(docs, { query: "interpreter" })
		expect(results.map((doc) => doc.slug)).toEqual([
			"title-match",
			"tag-match",
			"description-match"
		])
	})

	it("requires every keyword token to match (AND semantics)", () => {
		const results = searchDocuments(docs, { query: "interpreter parsing" })
		expect(results.map((doc) => doc.slug)).toEqual(["title-match"])
	})

	it("matches Spanish queries with or without diacritics", () => {
		expect(
			searchDocuments(docs, { query: "programacion logico" }).map(
				(doc) => doc.slug
			)
		).toEqual(["spanish-post"])

		expect(
			searchDocuments(docs, { query: "evaluador lógico" }).map(
				(doc) => doc.slug
			)
		).toEqual(["spanish-post"])
	})

	it("filters multiple selected tags using OR semantics", () => {
		const results = searchDocuments(docs, { tags: ["personal", "tutorial"] })
		expect(results.map((doc) => doc.slug)).toEqual([
			"description-match",
			"tag-match"
		])
	})

	it("matches tags case- and diacritic-insensitively", () => {
		const results = searchDocuments(docs, { tags: ["Programacion"] })
		expect(results.map((doc) => doc.slug)).toEqual(["spanish-post"])
	})

	it("combines OR tag filtering with AND keyword matching", () => {
		const results = searchDocuments(docs, {
			tags: ["personal", "tutorial"],
			query: "lexer"
		})
		expect(results.map((doc) => doc.slug)).toEqual(["tag-match"])
	})

	it("returns an empty array when nothing matches", () => {
		expect(searchDocuments(docs, { query: "nonexistentterm" })).toEqual([])
		expect(searchDocuments(docs, { tags: ["unknown-tag"] })).toEqual([])
	})
})

describe("highlightSegments", () => {
	it("preserves original Spanish diacritics when highlighting ASCII queries", () => {
		expect(
			highlightSegments("Un evaluador lógico de programación", [
				"logico",
				"programacion"
			])
		).toEqual([
			{ text: "Un evaluador ", matched: false },
			{ text: "lógico", matched: true },
			{ text: " de ", matched: false },
			{ text: "programación", matched: true }
		])
	})

	it("merges overlapping and adjacent token matches cleanly", () => {
		expect(
			highlightSegments("Introduction to Interpreters", [
				"inter",
				"interpreter"
			])
		).toEqual([
			{ text: "Introduction to ", matched: false },
			{ text: "Interpreter", matched: true },
			{ text: "s", matched: false }
		])
	})

	it("returns the original text unmatched when no tokens match", () => {
		expect(highlightSegments("Hello World", ["rust"])).toEqual([
			{ text: "Hello World", matched: false }
		])
		expect(highlightSegments("Hello World", [])).toEqual([
			{ text: "Hello World", matched: false }
		])
	})
})
