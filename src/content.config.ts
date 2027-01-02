import { defineCollection } from "astro:content"
import { glob } from "astro/loaders"
import { z } from "astro/zod"

const sourceSchema = z.object({
	title: z.string(),
	url: z.url(),
	publisher: z.string().optional()
})

const postsCollection = defineCollection({
	// Posts are standard GFM `.md` files (Keystatic uses `fields.mdx` with
	// `extension: "md"`). IDs drop the extension so they stay URL-friendly
	// (`hello-world.md` → `hello-world`).
	loader: glob({
		pattern: "**/*.md",
		base: "./src/content/posts",
		generateId: ({ entry }) => entry.replace(/\.md$/, "")
	}),
	schema: z.object({
		title: z.string(),
		description: z.string(),
		date: z.date(),
		lang: z.enum(["en", "es"]).default("en"),
		translationKey: z.string().optional(),
		tags: z.array(z.string()).default([]),
		sources: z.array(sourceSchema).default([]),
		"is-preview": z.boolean().optional().default(false)
	})
})

export const collections = {
	posts: postsCollection
}
