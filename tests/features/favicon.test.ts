import { assertEquals } from '@std/assert'
import '../init.ts'

document.head.innerHTML = '<link id="favicon" />'

let saved: unknown

Object.assign(globalThis, {
    chrome: { storage: { sync: { set: (value: { favicon?: string }) => saved = value.favicon } } },
})

const { favicon } = await import('../../src/scripts/features/others.ts')

const DEFAULT_ICON = '/src/assets/favicons/favicon.ico'

async function typeFavicon(value: string): Promise<string> {
    favicon(value, true)

    // longer than the debounce before saving
    await new Promise((resolve) => setTimeout(resolve, 500))

    return document.querySelector<HTMLLinkElement>('#favicon')?.getAttribute('href') ?? ''
}

for (const icon of ['🥳', '●', '★', '✦']) {
    Deno.test(`Tab favicon draws and saves ${icon}`, async () => {
        const drawn = await typeFavicon(icon)
        assertEquals(saved, icon)
        assertEquals(drawn.includes(`>${icon}</text>`), true)
    })
}

for (const text of ['a', '→']) {
    Deno.test(`Tab favicon falls back to the default icon for ${text}`, async () => {
        const drawn = await typeFavicon(text)
        assertEquals(saved, '')
        assertEquals(drawn, DEFAULT_ICON)
    })
}
