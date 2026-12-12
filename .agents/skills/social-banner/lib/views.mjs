// Phone/desktop view simulation for the banners.
//
// A network does not show the uploaded image verbatim: the header is a fixed
// box with `object-fit: cover` (so it may crop the canvas) and the author's
// avatar is drawn on top of the bottom-left corner. Both are modelled here so
// the composition can be judged and checked at the size people actually see.
//
// Each target may declare `views` in lib/targets.mjs:
//
//   views: [
//     { id: "mobile", label: "…", width: 390, height: 130,
//       avatar: { size: 72, left: 12, overlap: 30 } },
//     …
//   ]
//
// `overlap` is how many pixels of the avatar sit inside the banner box.

import { writeFile } from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"

const escapeHtml = (value) =>
	String(value)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")

// Maps a view back onto the canvas: the slice it actually shows and the avatar
// disc drawn over it, both in canvas pixels.
export const viewGeometry = (target, view) => {
	const scale = Math.max(view.width / target.width, view.height / target.height)
	const visible = {
		x: (target.width - view.width / scale) / 2,
		y: (target.height - view.height / scale) / 2,
		w: view.width / scale,
		h: view.height / scale
	}
	const avatar = {
		cx: visible.x + (view.avatar.left + view.avatar.size / 2) / scale,
		cy:
			visible.y +
			(view.height - view.avatar.overlap + view.avatar.size / 2) / scale,
		r: view.avatar.size / 2 / scale
	}
	return { scale, visible, avatar }
}

// Anything marked `data-svg` must survive the view's crop and stay clear of the
// avatar. `clearance` is in canvas px.
export const viewViolations = (target, view, elements, clearance = 12) => {
	const { visible, avatar } = viewGeometry(target, view)
	const issues = []
	for (const element of elements) {
		if (element.w <= 0 || element.h <= 0) continue
		const right = element.x + element.w
		const bottom = element.y + element.h
		if (
			element.x < visible.x + 1 ||
			element.y < visible.y + 1 ||
			right > visible.x + visible.w - 1 ||
			bottom > visible.y + visible.h - 1
		) {
			issues.push({
				element,
				reason: `${view.id}: outside the crop (${Math.round(visible.x)}, ${Math.round(visible.y)}, ${Math.round(visible.w)}x${Math.round(visible.h)})`
			})
			continue
		}
		const closestX = Math.min(Math.max(avatar.cx, element.x), right)
		const closestY = Math.min(Math.max(avatar.cy, element.y), bottom)
		if (
			Math.hypot(closestX - avatar.cx, closestY - avatar.cy) <
			avatar.r + clearance
		) {
			issues.push({
				element,
				reason: `${view.id}: under the profile avatar`
			})
		}
	}
	return issues
}

export const renderViewPreview = async ({
	browser,
	target,
	view,
	bannerFile,
	avatarFile,
	previewFile
}) => {
	const avatar = pathToFileURL(avatarFile).href
	const banner = path.basename(bannerFile)

	const html = `<!doctype html>
<html lang="en">
	<head>
		<meta charset="utf-8">
		<title>${escapeHtml(`${target.label} — ${view.label}`)}</title>
		<style>
			*, *::before, *::after { box-sizing: border-box; }
			html, body { margin: 0; padding: 0; width: ${view.width}px; height: ${view.height}px; overflow: hidden; background: #0a0d12; }
			.banner { position: absolute; inset: 0; overflow: hidden; }
			.banner img { display: block; width: 100%; height: 100%; object-fit: cover; }
			.avatar { position: absolute; left: ${view.avatar.left}px; top: ${view.height - view.avatar.overlap}px; width: ${view.avatar.size}px; height: ${view.avatar.size}px; border-radius: 50%; border: 3px solid #0a0d12; overflow: hidden; background: #161b22; }
			.avatar img { display: block; width: 100%; height: 100%; object-fit: cover; }
		</style>
	</head>
	<body>
		<div class="banner"><img src="./${banner}" alt=""></div>
		<div class="avatar"><img src="${avatar}" alt=""></div>
	</body>
</html>
`

	const htmlFile = previewFile.replace(/\.png$/, ".html")
	await writeFile(htmlFile, html, "utf8")

	const context = await browser.newContext({
		viewport: { width: view.width, height: view.height },
		deviceScaleFactor: 2
	})
	const page = await context.newPage()
	await page.goto(`file://${htmlFile}`)
	await page.evaluate(() => document.fonts.ready)
	// Make sure the banner and avatar bitmaps are decoded before capturing.
	await page.evaluate(() =>
		Promise.all(
			Array.from(document.images, (image) => image.decode().catch(() => {}))
		)
	)
	await page.screenshot({ path: previewFile, scale: "device" })
	await context.close()
	return previewFile
}
