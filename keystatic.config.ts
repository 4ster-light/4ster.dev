import { collection, config, fields } from "@keystatic/core"

export default config({
	storage: {
		kind: "github",
		repo: "4ster-light/4ster.dev"
	},
	collections: {
		posts: collection({
			label: "Posts",
			slugField: "title",
			path: "src/content/posts/*",
			format: { contentField: "body" },
			schema: {
				title: fields.slug({
					name: { label: "Title" }
				}),
				description: fields.text({
					label: "Description"
				}),
				date: fields.date({
					label: "Date"
				}),
				lang: fields.select({
					label: "Language",
					options: [
						{ label: "English", value: "en" },
						{ label: "Spanish", value: "es" }
					],
					defaultValue: "en"
				}),
				translationKey: fields.text({
					label: "Translation Key"
				}),
				tags: fields.array(fields.text({ label: "Tag" }), {
					label: "Tags",
					itemLabel: (props) => props.value || "Tag"
				}),
				sources: fields.array(
					fields.object({
						title: fields.text({ label: "Title" }),
						url: fields.url({ label: "URL" }),
						publisher: fields.text({ label: "Publisher / Author (optional)" })
					}),
					{
						label: "Sources",
						itemLabel: (props) =>
							props.fields.title.value || props.fields.url.value || "Source"
					}
				),
				"is-preview": fields.checkbox({
					label: "Preview",
					defaultValue: false
				}),
				body: fields.mdx({
					label: "Body",
					extension: "md",
					options: {
						// Files live in src/assets so the build can optimize them; the
						// markdown keeps using the clean /uploads/... URLs, which
						// src/lib/marked.ts resolves against this directory.
						image: {
							directory: "src/assets/uploads",
							publicPath: "/uploads"
						}
					}
				})
			}
		})
	}
})
