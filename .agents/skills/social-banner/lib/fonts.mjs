// Font manifest shared by the HTML template and the SVG backend.
//
// The site already ships these files under public/fonts, and src/styles/global.css
// documents the Fira Code unicode ranges, so the banners reuse the exact same
// assets instead of copying (or re-downloading) them.
//
// `weight` is the CSS font-weight descriptor; Fira Code ships as a variable font.

import path from "node:path"
import { pathToFileURL } from "node:url"

const LATIN =
	"U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD"

const LATIN_EXT =
	"U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF"

const GREEK =
	"U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF"

const SYMBOLS = "U+2000-2001, U+2004-2008, U+200A, U+23B8-23BD, U+2500-259F"

export const FONTS = [
	{
		family: "Banner Mono",
		weight: "300 700",
		style: "normal",
		file: "public/fonts/FiraCode-Latin.woff2",
		format: "woff2",
		mime: "font/woff2",
		unicodeRange: LATIN
	},
	{
		family: "Banner Mono",
		weight: "300 700",
		style: "normal",
		file: "public/fonts/FiraCode-LatinExt.woff2",
		format: "woff2",
		mime: "font/woff2",
		unicodeRange: LATIN_EXT
	},
	{
		family: "Banner Mono",
		weight: "300 700",
		style: "normal",
		file: "public/fonts/FiraCode-Symbols.woff2",
		format: "woff2",
		mime: "font/woff2",
		unicodeRange: SYMBOLS
	},
	{
		family: "Banner Sans",
		weight: "400",
		style: "normal",
		file: "public/fonts/FiraSans-Regular-latin.woff2",
		format: "woff2",
		mime: "font/woff2"
	},
	{
		family: "Banner Sans",
		weight: "500",
		style: "normal",
		file: "public/fonts/FiraSans-Medium-latin.woff2",
		format: "woff2",
		mime: "font/woff2",
		unicodeRange: LATIN
	},
	{
		family: "Banner Sans",
		weight: "500",
		style: "normal",
		file: "public/fonts/FiraSans-Medium-greek.woff2",
		format: "woff2",
		mime: "font/woff2",
		unicodeRange: GREEK
	}
]

const cssUrl = (font, root) => pathToFileURL(path.join(root, font.file)).href

export const fontFaceCss = (fonts, root) =>
	fonts
		.map(
			(font) => `@font-face {
	font-family: "${font.family}";
	src: url("${cssUrl(font, root)}") format("${font.format}");
	font-weight: ${font.weight};
	font-style: ${font.style};
	font-display: block;${font.unicodeRange ? `\n\tunicode-range: ${font.unicodeRange};` : ""}
}`
		)
		.join("\n\n")

// `fonts` must already carry their `.base64` payload (see build.mjs).
export const embeddedFontFaceCss = (fonts) =>
	fonts
		.map(
			(font) =>
				`@font-face{font-family:"${font.family}";src:url(data:${font.mime};base64,${font.base64}) format("${font.format}");font-weight:${font.weight};font-style:${font.style};${font.unicodeRange ? `unicode-range:${font.unicodeRange};` : ""}}`
		)
		.join("")
