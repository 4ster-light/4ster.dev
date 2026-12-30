import { expect, test } from "@playwright/test"

test.beforeEach(async ({ page }) => {
	await page.route("**/api/posts/**/comments", (route) =>
		route.fulfill({ json: { comments: [] } })
	)
	await page.route("**/api/likes/**", (route) =>
		route.fulfill({ json: { likes: 0, liked: false } })
	)
})

test("searches title, description, and tags only (not body) and highlights matches", async ({
	page
}) => {
	await page.goto("/en/blog")

	const cards = page.locator("[data-post-card]:visible")
	const initialCount = await cards.count()
	expect(initialCount).toBeGreaterThan(2)

	// Preview posts must not appear in the listing.
	await expect(
		page.locator('[data-post-card][data-slug="procedural-generation"]')
	).toHaveCount(0)

	const input = page.locator("[data-search-input]")

	// Body-only text ("Space Invaders" in hello-world) should not match.
	await input.fill("Space Invaders")
	await expect(cards).toHaveCount(0)
	await expect(page.locator("[data-blog-empty]")).toBeVisible()

	// Description + title match highlights terms inside <mark class="search-highlight">.
	await input.fill("versioning")
	await expect(cards).toHaveCount(1)
	const card = page.locator(
		'[data-post-card][data-slug="github-immutable-tags"]'
	)
	await expect(card).toBeVisible()
	await expect(card.locator("mark.search-highlight")).toHaveText(["versioning"])
	await expect(page).toHaveURL(/\/en\/blog\?q=versioning$/)
	await expect(page.locator("[data-search-status]")).toContainText(
		`Showing 1 of ${initialCount} posts`
	)

	// Clearing search removes highlight marks.
	await page.locator("[data-search-clear]").click()
	await expect(cards).toHaveCount(initialCount)
	await expect(card.locator("mark.search-highlight")).toHaveCount(0)
})

test("collapses overflow tags behind a +N more toggle and pins active overflow tags", async ({
	page
}) => {
	await page.goto("/en/blog")

	const visibleTagButtons = page.locator("[data-tag-button]:visible")
	const allTagButtons = page.locator("[data-tag-button]")
	const toggle = page.locator("[data-tags-toggle]")

	const totalTags = await allTagButtons.count()
	expect(totalTags).toBeGreaterThan(8)
	await expect(visibleTagButtons).toHaveCount(8)
	await expect(toggle).toBeVisible()
	await expect(toggle).toHaveAttribute("aria-expanded", "false")
	await expect(toggle).toHaveText(`+${totalTags - 8} more`)

	// Expanding shows all tags and flips button copy.
	await toggle.click()
	await expect(visibleTagButtons).toHaveCount(totalTags)
	await expect(toggle).toHaveAttribute("aria-expanded", "true")
	await expect(toggle).toHaveText("Show less")

	// Select an overflow tag, then collapse: the active overflow tag stays pinned visible.
	const overflowTag = page
		.locator('[data-tag-button][data-tag-overflow="true"]')
		.first()
	await overflowTag.click()
	await toggle.click()
	await expect(overflowTag).toBeVisible()
	await expect(visibleTagButtons).toHaveCount(9)
	await expect(toggle).toHaveText(`+${totalTags - 9} more`)
})

test("supports OR multi-tag filtering, highlights selected tags, and reveals overflow card tags", async ({
	page
}) => {
	await page.goto("/en/blog")

	const cards = page.locator("[data-post-card]:visible")
	// Expand tags so we can click any tag cleanly.
	const toggle = page.locator("[data-tags-toggle]")
	if (await toggle.isVisible()) await toggle.click()

	const pythonTag = page.locator('[data-tag-button][data-tag-key="python"]')
	const githubTag = page.locator('[data-tag-button][data-tag-key="github"]')

	// Before filtering, `python` (6th tag on introduction-to-interpreters) is hidden on the card.
	const interpCard = page.locator(
		'[data-post-card][data-slug="introduction-to-interpreters"]'
	)
	const interpPythonPill = interpCard.locator(
		'[data-card-tag][data-tag-key="python"]'
	)
	await expect(interpPythonPill).toBeHidden()

	await pythonTag.click()
	await expect(pythonTag).toHaveAttribute("aria-pressed", "true")
	await expect(interpCard).toBeVisible()
	// Selecting `python` reveals and highlights the overflow tag pill on the card.
	await expect(interpPythonPill).toBeVisible()
	await expect(interpPythonPill).toHaveAttribute("data-tag-highlighted", "true")

	const pythonCount = await cards.count()

	// Selecting a second tag expands results (OR semantics).
	await githubTag.click()
	await expect(githubTag).toHaveAttribute("aria-pressed", "true")
	await expect(cards).toHaveCount(pythonCount + 1)
	const githubCard = page.locator(
		'[data-post-card][data-slug="github-immutable-tags"]'
	)
	await expect(
		githubCard.locator('[data-card-tag][data-tag-key="github"]')
	).toHaveAttribute("data-tag-highlighted", "true")

	// Combining with a keyword narrows within the OR tag union.
	await page.locator("[data-search-input]").fill("immutable")
	await expect(cards).toHaveCount(1)
	await expect(githubCard).toBeVisible()
	await expect(githubCard.locator("mark.search-highlight")).toHaveText([
		"immutable"
	])

	// Reset restores all posts, hides overflow card tags, and clears URL params.
	await page.locator("[data-search-meta] [data-search-reset]").click()
	await expect(page).toHaveURL(/\/en\/blog\/?$/)
	await expect(interpPythonPill).toBeHidden()
	await expect(pythonTag).toHaveAttribute("aria-pressed", "false")
	await expect(githubTag).toHaveAttribute("aria-pressed", "false")
})

test("restores keyword and tag filters from URL parameters on load", async ({
	page
}) => {
	await page.goto("/en/blog?q=immutable&tag=github")

	const cards = page.locator("[data-post-card]:visible")
	const githubTag = page.locator('[data-tag-button][data-tag-key="github"]')

	await expect(page.locator("[data-search-input]")).toHaveValue("immutable")
	await expect(githubTag).toBeVisible()
	await expect(githubTag).toHaveAttribute("aria-pressed", "true")
	await expect(cards).toHaveCount(1)
	await expect(
		page.locator(
			'[data-post-card][data-slug="github-immutable-tags"] mark.search-highlight'
		)
	).toHaveText(["immutable"])
})

test("supports accent-insensitive Spanish search with accented highlighting on /es/blog", async ({
	page
}) => {
	await page.goto("/es/blog")

	const input = page.locator("[data-search-input]")
	const cards = page.locator("[data-post-card]:visible")

	await input.fill("evaluador logico")
	await expect(cards).toHaveCount(1)
	const card = page.locator(
		'[data-post-card][data-slug="introduccion-a-los-interpretes"]'
	)
	await expect(card).toBeVisible()
	await expect(
		card.locator("[data-post-title] mark.search-highlight")
	).toHaveText(["evaluador", "lógico"])

	await page.locator("[data-search-clear]").click()
	await expect(input).toHaveValue("")

	const toggle = page.locator("[data-tags-toggle]")
	if (await toggle.isVisible()) await toggle.click()
	const tagButton = page.locator(
		'[data-tag-button][data-tag-key="programacion"]'
	)
	await tagButton.click()
	await expect(tagButton).toHaveAttribute("aria-pressed", "true")
	await expect(
		page.locator(
			'[data-post-card][data-slug="python-y-desarrolladores-junior"]'
		)
	).toBeVisible()
})

test("clicking a tag on a post header navigates to the filtered blog listing", async ({
	page
}) => {
	await page.goto("/en/posts/github-immutable-tags")

	await page.locator("#main-content header a", { hasText: "github" }).click()

	await expect(page).toHaveURL(/\/en\/blog\?tag=github$/)
	const githubTag = page.locator('[data-tag-button][data-tag-key="github"]')
	await expect(githubTag).toBeVisible()
	await expect(githubTag).toHaveAttribute("aria-pressed", "true")
	await expect(page.locator("[data-post-card]:visible")).toHaveCount(1)
	await expect(
		page.locator(
			'[data-post-card][data-slug="github-immutable-tags"] [data-card-tag][data-tag-key="github"]'
		)
	).toHaveAttribute("data-tag-highlighted", "true")
})

test("keyboard shortcuts focus, clear, and blur the search input", async ({
	page
}) => {
	await page.goto("/en/blog")

	const input = page.locator("[data-search-input]")
	await page.keyboard.press("/")
	await expect(input).toBeFocused()

	await page.keyboard.type("python")
	await expect(input).toHaveValue("python")

	await page.keyboard.press("Escape")
	await expect(input).toHaveValue("")
	await expect(input).toBeFocused()

	await page.keyboard.press("Escape")
	await expect(input).not.toBeFocused()
})
