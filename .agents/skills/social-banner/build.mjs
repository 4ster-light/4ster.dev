#!/usr/bin/env node
// Builds every social banner from banner.config.json.
//
//   node .skills/social-banner/build.mjs [--out <dir>] [--only linkedin,og-card]
//
// For each target this writes:
//   <id>.png      exact network size (1x)
//   <id>@2x.png   high-DPI 2x render
//   <id>.svg      standalone vector version with embedded fonts
//   <id>.html     the rendered HTML/CSS page (inspect/iterate in a browser)
//
// PNGs come from Chromium (Playwright); the SVG is sampled from the same DOM,
// so both outputs share one layout.

import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { chromium } from "@playwright/test"
import { sampleDiagnostics, sampleScene } from "./lib/capture.mjs"
import { loadConfig } from "./lib/config.mjs"
import { FONTS } from "./lib/fonts.mjs"
import { sceneToSvg } from "./lib/svg.mjs"
import { TARGETS, targetById, themeTokens } from "./lib/targets.mjs"
import { projectRoot, renderDocument } from "./lib/template.mjs"
import { renderViewPreview, viewViolations } from "./lib/views.mjs"

const arguments_ = process.argv.slice(2)
const flag = (name) => {
	const index = arguments_.indexOf(name)
	return index === -1 ? null : arguments_[index + 1]
}

const outDirArgument = flag("--out")
const only = flag("--only")
	?.split(",")
	.map((id) => id.trim())
	.filter(Boolean)
const selected = only ? only.map(targetById) : TARGETS

const outDir = outDirArgument
	? path.resolve(outDirArgument)
	: path.join(projectRoot, "dist/banners")

const fontPayload = async () =>
	Promise.all(
		FONTS.map(async (font) => {
			const binary = await readFile(path.join(projectRoot, font.file))
			return { ...font, base64: binary.toString("base64") }
		})
	)

const formatSize = (bytes) =>
	bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} B`

const main = async () => {
	const config = await loadConfig()
	const theme = themeTokens(config)
	const fonts = await fontPayload()

	await mkdir(outDir, { recursive: true })

	const browser = await chromium.launch({
		args: ["--force-color-profile=srgb", "--hide-scrollbars"]
	})

	const results = []

	try {
		for (const target of selected) {
			const { html } = await renderDocument(config, target)
			const htmlPath = path.join(outDir, `${target.id}.html`)
			await writeFile(htmlPath, html, "utf8")

			const context = await browser.newContext({
				viewport: { width: target.width, height: target.height },
				deviceScaleFactor: 2,
				reducedMotion: "no-preference",
				colorScheme: "dark"
			})
			const page = await context.newPage()
			await page.goto(`file://${htmlPath}`)
			await page.evaluate(() => document.fonts.ready)
			// Freeze the blinking cursor fully visible for the still exports.
			await page.evaluate(() =>
				document.documentElement.classList.add("capture")
			)
			await page.evaluate(
				() =>
					new Promise((resolve) =>
						requestAnimationFrame(() => requestAnimationFrame(resolve))
					)
			)

			const png = path.join(outDir, `${target.id}.png`)
			const png2x = path.join(outDir, `${target.id}@2x.png`)
			await page.screenshot({ path: png, scale: "css" })
			await page.screenshot({ path: png2x, scale: "device" })

			const scene = await page.evaluate(sampleScene)
			const diagnostics = await page.evaluate(sampleDiagnostics)
			const views = []
			for (const view of target.views ?? []) {
				const previewFile = path.join(outDir, `${view.id}-${target.id}.png`)
				await renderViewPreview({
					browser,
					target,
					view,
					bannerFile: png2x,
					avatarFile: path.join(projectRoot, "public/pfp-320.webp"),
					previewFile
				})
				views.push({
					view,
					previewFile,
					issues: viewViolations(target, view, diagnostics.elements)
				})
			}
			const svg = sceneToSvg({ scene, target, theme, config, fonts })
			const svgPath = path.join(outDir, `${target.id}.svg`)
			await writeFile(svgPath, svg, "utf8")

			// Some targets are also published straight into the site (og:image).
			let published = null
			if (target.publish) {
				published = path.join(projectRoot, target.publish.file)
				await copyFile(target.publish.from === "png2x" ? png2x : png, published)
			}

			const sizes = await Promise.all(
				[png, png2x, svgPath, htmlPath].map(async (file) => ({
					file: path.basename(file),
					size: (await readFile(file)).byteLength
				}))
			)

			results.push({
				target,
				htmlPath,
				diagnostics,
				sizes,
				views,
				published,
				items: scene.items.length
			})
			await context.close()
		}
	} finally {
		await browser.close()
	}

	console.log(
		`\nBanners written to ${path.relative(process.cwd(), outDir) || outDir}`
	)
	for (const result of results) {
		const { target, sizes, items } = result
		console.log(
			`\n  ${target.id}  ${target.label}  ${target.width}x${target.height} (${target.ratio})`
		)
		console.log(
			`    safe zone: left ${target.css["--safe"]} · avatar-free · ${items} vector items`
		)
		console.log(
			`    files: ${sizes.map((entry) => `${entry.file} ${formatSize(entry.size)}`).join(" · ")}`
		)
		if (result.published) {
			console.log(
				`    published to site: ${path.relative(process.cwd(), result.published)}`
			)
		}
		if (result.views?.length) {
			console.log(
				`    previews: ${result.views.map((entry) => path.basename(entry.previewFile)).join(" · ")}`
			)
			const issues = result.views.flatMap((entry) => entry.issues)
			if (issues.length > 0) {
				console.log("    safe-zone warnings:")
				for (const issue of issues) {
					console.log(
						`      <${issue.element.className}> ${JSON.stringify(issue.element.text)} — ${issue.reason}`
					)
				}
			}
		}
		if (result.diagnostics?.overflowing?.length) {
			console.log("    overflow warnings:")
			for (const element of result.diagnostics.overflowing) {
				console.log(
					`      <${element.tag} class="${element.className}"> right=${element.right} bottom=${element.bottom} ${JSON.stringify(element.text)}`
				)
			}
		}
	}
	console.log(
		"\nOpen dist/banners/<target>.html to iterate on the layout, then rerun `pnpm run build:banners`.\n"
	)
}

main().catch((error) => {
	console.error(error)
	process.exitCode = 1
})
