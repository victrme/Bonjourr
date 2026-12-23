import { assertEquals } from '@std/assert'
import '../init.ts'

import type { BackgroundImage } from '../../src/types/shared.ts'

document.body.innerHTML = `
    <div id="credit-container">
        <div id="credit">
            <button id="b_interface-background-url" class="hidden"></button>
            <span id="credit-url-confirm" class="hidden">
                <span class="trn">Are you sure to delete?</span>
                <button id="b_interface-background-url-confirm-yes" type="button">Yes</button>
                <button id="b_interface-background-url-confirm-no" type="button">No</button>
            </span>
        </div>
    </div>
`

const { updateCredits } = await import('../../src/scripts/features/backgrounds/credits.ts')
const { toggleBackgroundUrl } = await import('../../src/scripts/features/backgrounds/urls.ts')
const { LOCAL_DEFAULT, SYNC_DEFAULT } = await import('../../src/scripts/defaults.ts')
const { storage } = await import('../../src/scripts/storage.ts')

const media: BackgroundImage = {
    format: 'image',
    page: 'https://unsplash.com/photos/example',
    username: 'example',
    urls: {
        full: 'https://images.unsplash.com/photo-example.jpg',
        small: 'https://images.unsplash.com/photo-example.jpg?w=200',
    },
}

Deno.test({
    name: 'Current wallpaper URL can be added to and removed from the URL collection',
    sanitizeOps: false,
    sanitizeResources: false,
    fn: async () => {
        const sync = structuredClone(SYNC_DEFAULT)
        const local = structuredClone(LOCAL_DEFAULT)

        localStorage.clear()
        storage.type.init()
        await storage.sync.set(sync)
        storage.local.set(local)

        assertEquals(await toggleBackgroundUrl(media), true)

        const addedSync = await storage.sync.get('backgrounds')
        const addedLocal = await storage.local.get()

        assertEquals(addedSync.backgrounds.urls, media.urls.full)
        assertEquals(addedLocal.backgroundUrls[media.urls.full].state, 'OK')
        assertEquals(addedLocal.backgroundUrls[media.urls.full].format, 'image')

        assertEquals(await toggleBackgroundUrl(media), false)

        const removedSync = await storage.sync.get('backgrounds')
        const removedLocal = await storage.local.get()

        assertEquals(removedSync.backgrounds.urls, '')
        assertEquals(removedLocal.backgroundUrls[media.urls.full], undefined)
    },
})

Deno.test({
    name: 'Credit button confirms URL removal when using the URL wallpaper type',
    sanitizeOps: false,
    sanitizeResources: false,
    fn: async () => {
        const sync = structuredClone(SYNC_DEFAULT)
        const local = structuredClone(LOCAL_DEFAULT)
        const button = document.getElementById('b_interface-background-url') as HTMLButtonElement
        const confirm = document.getElementById('credit-url-confirm') as HTMLSpanElement
        const confirmYes = document.getElementById('b_interface-background-url-confirm-yes') as HTMLButtonElement
        const confirmNo = document.getElementById('b_interface-background-url-confirm-no') as HTMLButtonElement

        sync.backgrounds.type = 'urls'
        localStorage.clear()
        storage.type.init()
        await storage.sync.set(sync)
        storage.local.set(local)

        updateCredits(media)
        await wait(10)

        assertEquals(button.classList.contains('hidden'), false)
        assertEquals(button.classList.contains('in-collection'), false)
        assertEquals(button.title, 'Add to URL collection')
        assertEquals(button.parentElement?.id, 'credit')
        assertEquals(document.getElementById('credit')?.lastElementChild, confirm)
        assertEquals(confirm.classList.contains('hidden'), true)

        button.click()
        await wait(10)

        const addedSync = await storage.sync.get('backgrounds')
        assertEquals(addedSync.backgrounds.urls, media.urls.full)
        assertEquals(button.classList.contains('in-collection'), true)
        assertEquals(button.title, 'Remove from URL collection')
        assertEquals(confirm.classList.contains('hidden'), true)

        button.click()
        await wait(10)

        assertEquals(confirm.classList.contains('hidden'), false)
        assertEquals((await storage.sync.get('backgrounds')).backgrounds.urls, media.urls.full)
        assertEquals(button.classList.contains('in-collection'), true)

        confirmNo.click()
        await wait(10)

        assertEquals(confirm.classList.contains('hidden'), true)
        assertEquals((await storage.sync.get('backgrounds')).backgrounds.urls, media.urls.full)
        assertEquals(button.classList.contains('in-collection'), true)

        button.click()
        await wait(10)
        assertEquals(confirm.classList.contains('hidden'), false)

        confirmYes.click()
        await wait(10)

        const removedSync = await storage.sync.get('backgrounds')
        assertEquals(removedSync.backgrounds.urls, '')
        assertEquals(button.classList.contains('in-collection'), false)
        assertEquals(button.title, 'Add to URL collection')
        assertEquals(confirm.classList.contains('hidden'), true)
    },
})

Deno.test({
    name: 'Credit button removes URL immediately without confirmation for other wallpaper types',
    sanitizeOps: false,
    sanitizeResources: false,
    fn: async () => {
        const sync = structuredClone(SYNC_DEFAULT)
        const local = structuredClone(LOCAL_DEFAULT)
        const button = document.getElementById('b_interface-background-url') as HTMLButtonElement
        const confirm = document.getElementById('credit-url-confirm') as HTMLSpanElement

        sync.backgrounds.type = 'images'
        localStorage.clear()
        storage.type.init()
        await storage.sync.set(sync)
        storage.local.set(local)
        await toggleBackgroundUrl(media)

        updateCredits(media)
        await wait(10)

        assertEquals(button.classList.contains('in-collection'), true)
        assertEquals(confirm.classList.contains('hidden'), true)

        button.click()
        await wait(10)

        assertEquals((await storage.sync.get('backgrounds')).backgrounds.urls, '')
        assertEquals(button.classList.contains('in-collection'), false)
        assertEquals(confirm.classList.contains('hidden'), true)
    },
})

function wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
}
