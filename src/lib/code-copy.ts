const timers = new WeakMap<HTMLButtonElement, number>()
let counter = 0
let lastMessage = ""
let listenersBound = false

function extractCodeText(target: HTMLElement): string {
	const lines = Array.from(target.querySelectorAll<HTMLElement>(".line"))
	if (lines.length === 0) return target.textContent ?? ""
	return lines
		.map((line) => {
			const clone = line.cloneNode(true) as HTMLElement
			clone.querySelector(".line-number")?.remove()
			return clone.textContent ?? ""
		})
		.join("\n")
}

function report(button: HTMLButtonElement, ok: boolean): void {
	const status = button.nextElementSibling
	const existing = timers.get(button)
	if (existing !== undefined) window.clearTimeout(existing)

	button.removeAttribute("data-copied")
	button.removeAttribute("data-failed")

	let message = ok ? "Copied" : "Copy failed"
	if (message === lastMessage) message += "\u00A0"
	lastMessage = message

	if (status instanceof HTMLElement) status.textContent = ""
	void button.offsetWidth
	button.setAttribute(ok ? "data-copied" : "data-failed", "")
	if (status instanceof HTMLElement) {
		requestAnimationFrame(() => {
			status.textContent = message
		})
	}

	timers.set(
		button,
		window.setTimeout(() => {
			button.removeAttribute("data-copied")
			button.removeAttribute("data-failed")
			if (status instanceof HTMLElement) status.textContent = ""
		}, 1800)
	)
}

async function copyCode(
	button: HTMLButtonElement,
	target: HTMLElement
): Promise<void> {
	const text = extractCodeText(target)
	if (!text) return
	try {
		await navigator.clipboard.writeText(text)
		report(button, true)
	} catch {
		report(button, false)
	}
}

function bindCopyListeners(): void {
	if (listenersBound) return
	listenersBound = true

	// Use native Invoker Commands when available; fall back to delegated clicks
	// otherwise so a click never triggers both paths.
	if ("CommandEvent" in window) {
		document.addEventListener(
			"command",
			(event) => {
				const commandEvent = event as Event & {
					command?: string
					source?: Element | null
				}
				if (commandEvent.command !== "--copy") return
				if (
					!(commandEvent.source instanceof HTMLButtonElement) ||
					!(commandEvent.target instanceof HTMLElement)
				) {
					return
				}
				void copyCode(commandEvent.source, commandEvent.target)
			},
			true
		)
		return
	}

	document.addEventListener("click", (event) => {
		if (event.defaultPrevented) return
		const origin = event.target
		if (!(origin instanceof Element)) return
		const button = origin.closest('button[command="--copy"]')
		if (!(button instanceof HTMLButtonElement)) return
		const targetId = button.getAttribute("commandfor")
		if (!targetId) return
		const target = document.getElementById(targetId)
		if (target) void copyCode(button, target)
	})
}

export function enhanceCodeBlocks(): void {
	bindCopyListeners()

	const blocks = document.querySelectorAll<HTMLElement>(".shiki-wrapper")
	for (const wrapper of blocks) {
		if (wrapper.querySelector(".code-copy-wrap")) continue
		const code = wrapper.querySelector<HTMLElement>("pre > code")
		if (!code) continue

		if (!code.id) {
			counter += 1
			code.id = `code-block-${counter}`
		}

		const container = document.createElement("span")
		container.className = "code-copy-wrap"

		const button = document.createElement("button")
		button.type = "button"
		button.className = "code-copy"
		button.textContent = "Copy"
		button.setAttribute("command", "--copy")
		button.setAttribute("commandfor", code.id)

		const status = document.createElement("span")
		status.className = "code-copy-status"
		status.setAttribute("role", "status")

		container.appendChild(button)
		container.appendChild(status)
		wrapper.appendChild(container)
	}
}
