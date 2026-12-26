import { assertEquals } from '@std/assert'
import './init.ts'

import type { Local } from '../src/types/local.ts'

const { LOCAL_DEFAULT, SYNC_DEFAULT } = await import('../src/scripts/defaults.ts')
const { storage } = await import('../src/scripts/storage.ts')

function withMockChromeLocalStorage(
    stored: Record<string, unknown>,
    fn: () => Promise<void>,
): Promise<void> {
    const originalChrome = globalThis.chrome
    const originalStartupStorage = globalThis.startupStorage

    globalThis.chrome = {
        storage: {
            local: {
                get: (keys?: string | string[] | null): Promise<Record<string, unknown>> => {
                    if (keys === undefined || keys === null) {
                        return Promise.resolve({ ...stored })
                    }

                    const requested = Array.isArray(keys) ? keys : [keys]
                    const result: Record<string, unknown> = {}

                    for (const key of requested) {
                        if (key in stored) {
                            result[key] = stored[key]
                        }
                    }

                    return Promise.resolve(result)
                },
            },
        },
    } as unknown as typeof chrome

    return fn().finally(() => {
        globalThis.chrome = originalChrome
        globalThis.startupStorage = originalStartupStorage
    })
}

Deno.test('storage.local.get returns LOCAL_DEFAULT values when webext local storage is empty', async () => {
    await withMockChromeLocalStorage({}, async () => {
        globalThis.startupStorage = {}
        storage.type.init()

        const local = await storage.local.get()

        assertEquals(local.backgroundFiles, {})
        assertEquals(local.backgroundUrls, {})
        assertEquals(local.backgroundCollections, {})
    })
})

Deno.test('storage.local.get merges defaults with existing webext local storage keys', async () => {
    const existing: Partial<Local> = {
        userQuoteSelection: 3,
    }

    await withMockChromeLocalStorage(existing, async () => {
        globalThis.startupStorage = {}
        storage.type.init()

        const local = await storage.local.get()

        assertEquals(local.userQuoteSelection, 3)
        assertEquals(local.backgroundFiles, {})
    })
})

Deno.test('storage.local.get returns defaults for specific missing keys in webext mode', async () => {
    await withMockChromeLocalStorage({}, async () => {
        globalThis.startupStorage = {
            local: {
                ...structuredClone(LOCAL_DEFAULT),
                syncStorage: structuredClone(SYNC_DEFAULT),
            },
        }
        storage.type.init()

        const local = await storage.local.get('backgroundFiles')

        assertEquals(local.backgroundFiles, {})
    })
})

Deno.test('storage.local.get does not share mutable references with LOCAL_DEFAULT', async () => {
    await withMockChromeLocalStorage({}, async () => {
        globalThis.startupStorage = {}
        storage.type.init()

        const first = await storage.local.get()
        first.backgroundFiles.test = {
            format: 'image',
            lastUsed: '2026-01-01',
        }

        const second = await storage.local.get()

        assertEquals(LOCAL_DEFAULT.backgroundFiles, {})
        assertEquals(second.backgroundFiles, {})
    })
})
