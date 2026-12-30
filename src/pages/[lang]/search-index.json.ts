import { getCollection } from "astro:content"
import type { APIRoute, GetStaticPaths } from "astro"
import { publishedPosts } from "../../lib/posts.ts"
import { toSearchDocument } from "../../lib/search.ts"
import { LANGUAGES, type Lang } from "../../lib/site.ts"

export const prerender = true

export const getStaticPaths: GetStaticPaths = () =>
	LANGUAGES.map((lang) => ({ params: { lang } }))

export const GET: APIRoute = async ({ params }) => {
	const lang = (params.lang ?? "en") as Lang
	const documents = publishedPosts(await getCollection("posts"))
		.filter((post) => post.data.lang === lang)
		.map(toSearchDocument)

	return new Response(JSON.stringify(documents), {
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "public, max-age=3600"
		}
	})
}
