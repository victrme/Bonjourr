import { applyBackground, removeBackgrounds } from './index.ts'
import { stringMaxSize } from '../../shared/generic.ts'
import { needsChange } from '../../shared/time.ts'
import { storage } from '../../storage.ts'

import type { BackgroundUrl, BackgroundUrlState, Local } from '../../../types/local.ts'
import type { Background, BackgroundImage } from '../../../types/shared.ts'
import type { EditorOptions, PrismEditor } from 'prism-code-editor'
import type { Backgrounds } from '../../../types/sync.ts'

type UrlInfos = {
    state: BackgroundUrlState
    format: 'image' | 'video'
    duration?: number
    needsProxy: boolean
}

let globalUrlValue = ''
let backgroundUrlsEditor: PrismEditor | undefined

export function urlsCacheControl(backgrounds: Backgrounds, local: Local, needNew?: boolean): void {
    const urls = lastUsedValidUrls(local.backgroundUrls)

    if (urls.length === 0) {
        removeBackgrounds()
        return
    }

    const url = urls[0]
    const freq = backgrounds.frequency
    const metadata = local.backgroundUrls[url]
    const lastUsed = new Date(metadata.lastUsed).getTime()

    needNew ??= needsChange(freq, lastUsed)

    if (urls.length > 1 && needNew) {
        urls.shift()

        const rand = Math.floor(Math.random() * urls.length)
        const url = urls[rand]
        const now = new Date().toString()
        const metadata = local.backgroundUrls[url]

        applyBackground(urlAsBackgroundMedia(url, metadata))
        local.backgroundUrls[url].lastUsed = now
        storage.local.set(local)
        return
    }

    applyBackground(urlAsBackgroundMedia(url, metadata))
}

export function lastUsedValidUrls(metadatas: Local['backgroundUrls']): string[] {
    const getTime = (item: BackgroundUrl) => new Date(item.lastUsed).getTime()
    const entries = Object.entries(metadatas)

    const sortedUrls = entries.toSorted((a, b) => getTime(b[1]) - getTime(a[1]))
    const validOnly = sortedUrls.filter(([_, metadata]) => metadata.state === 'OK')
    const urls = validOnly.map(([url, _]) => url)

    return urls
}

function urlAsBackgroundMedia(url: string, metadata: BackgroundUrl): Background {
    if (metadata.format === 'video') {
        return {
            format: 'video',
            duration: metadata.duration ?? 8,
            page: '',
            username: '',
            urls: {
                full: url,
                small: url,
            },
        }
    }

    return {
        format: 'image',
        page: '',
        username: '',
        urls: {
            full: url,
            small: url,
        },
    }
}

export function getUrlsAsCollection(local: Local): [string[], BackgroundImage[]] {
    const entries = Object.entries(local.backgroundUrls)
    const working = entries.filter((entry) => entry[1].state === 'OK')
    const sorted = working.toSorted((a, b) => new Date(a[1].lastUsed).getTime() - new Date(b[1].lastUsed).getTime())
    const urls = sorted.map(([key]) => key)

    return [
        urls,
        urls.map((url) => ({
            format: 'image',
            page: '',
            username: '',
            urls: {
                full: url,
                medium: url,
                small: url,
            },
        })),
    ]
}

// Editor

export async function initUrlsEditor(backgrounds: Backgrounds, local: Local): Promise<void> {
    globalUrlValue = backgrounds.urls

    const { createBackgroundUrlsEditor } = await import('../csseditor.ts')

    const options: EditorOptions = {
        language: 'uri',
        value: backgrounds.urls,
    }

    backgroundUrlsEditor = createBackgroundUrlsEditor(options)

    const tabCommand = backgroundUrlsEditor.keyCommandMap.Tab

    backgroundUrlsEditor.textarea.id = 'background-urls-editor-textarea'
    backgroundUrlsEditor.textarea.maxLength = 8080
    backgroundUrlsEditor.textarea.placeholder = 'https://picsum.photos/200\n'

    backgroundUrlsEditor.on('update', (value) => {
        toggleUrlsButton(globalUrlValue, stringMaxSize(value, 8080))
    })

    backgroundUrlsEditor.keyCommandMap.Tab = (e, selection, value) => {
        if (document.body.matches('.tabbing')) {
            return false
        }

        return tabCommand?.(e, selection, value)
    }

    for (const [url, { state }] of Object.entries(local.backgroundUrls)) {
        highlightUrlsEditorLine(url, state)
    }
}

function highlightUrlsEditorLine(url: string, state: BackgroundUrlState): void {
    if (!backgroundUrlsEditor) {
        return
    }

    const lines = backgroundUrlsEditor.wrapper.querySelectorAll('.pce-line')
    const line = lines.values().find((l) => l.textContent === `${url}\n`)
    const noContent = !line?.textContent?.replace('\n', '')
    const lineState = noContent ? 'NONE' : state

    line?.classList.toggle('loading', lineState === 'LOADING')
    line?.classList.toggle('error', lineState === 'NOT_MEDIA')
    line?.classList.toggle('good', lineState === 'OK')
    line?.classList.toggle('warn', lineState === 'CANT_REACH' || lineState === 'NOT_URL')
}

export function toggleUrlsButton(storage: string, value: string): void {
    const button = document.querySelector<HTMLButtonElement>('#b_background-urls')

    if (storage === value) {
        button?.setAttribute('disabled', '')
    } else {
        button?.removeAttribute('disabled')
    }
}

export function applyUrls(backgrounds: Backgrounds): void {
    const editorValue = backgroundUrlsEditor?.value ?? ''
    const backgroundUrls = buildBackgroundUrls(parseUrlList(editorValue), 'NONE')

    globalUrlValue = backgrounds.urls = editorValue
    storage.local.set({ backgroundUrls })
    storage.sync.set({ backgrounds })

    toggleUrlsButton('osef', 'osef')
    checkUrlInfos(backgroundUrls)
    document.dispatchEvent(new Event('urlscollectionchange'))
}

export function getBackgroundUrl(background?: Background): string {
    if (!background || background.file) {
        return ''
    }

    const url = background.urls?.full?.trim() ?? ''
    return url.startsWith('http') ? url : ''
}

export function isUrlInCollection(backgrounds: Backgrounds, url: string): boolean {
    return parseUrlList(backgrounds.urls ?? '').includes(url)
}

export async function toggleBackgroundUrl(background: Background): Promise<boolean | undefined> {
    const url = getBackgroundUrl(background)

    if (!url) {
        return
    }

    const sync = await storage.sync.get('backgrounds')
    const local = await storage.local.get()
    const backgrounds = sync.backgrounds
    const urls = parseUrlList(backgrounds.urls ?? '')
    const isAdded = urls.includes(url)

    if (local.backgroundUrls === undefined) {
        local.backgroundUrls = {}
    }

    if (isAdded) {
        delete local.backgroundUrls[url]
    } else {
        local.backgroundUrls[url] = {
            lastUsed: new Date().toString(),
            format: background.format,
            state: 'OK',
            ...(background.format === 'video' ? { duration: background.duration } : {}),
        }
    }

    backgrounds.urls = (isAdded ? urls.filter((item) => item !== url) : [...urls, url]).join('\n')

    await storage.sync.set({ backgrounds })
    storage.local.set({ backgroundUrls: local.backgroundUrls })

    updateUrlsEditor(backgrounds.urls, local)
    document.dispatchEvent(
        new CustomEvent('updateSettingsBeforeInit', {
            detail: {
                key: 'backgrounds',
                value: backgrounds,
            },
        }),
    )
    document.dispatchEvent(new Event('urlscollectionchange'))

    if (isAdded && backgrounds.type === 'urls') {
        urlsCacheControl(backgrounds, local, true)
    }

    return !isAdded
}

function updateUrlsEditor(urls: string, local: Local): void {
    globalUrlValue = urls

    if (!backgroundUrlsEditor) {
        return
    }

    backgroundUrlsEditor.setOptions({ value: urls })
    toggleUrlsButton(globalUrlValue, urls)

    for (const [url, { state }] of Object.entries(local.backgroundUrls)) {
        highlightUrlsEditorLine(url, state)
    }
}

export function parseUrlList(urls: string): string[] {
    return urls
        .split('\n')
        .map((url) => url.trim())
        .filter((url) => url.startsWith('http'))
}

export function buildBackgroundUrls(urls: string[], initialState: BackgroundUrlState = 'OK'): Local['backgroundUrls'] {
    const backgroundUrls: Local['backgroundUrls'] = {}

    for (const url of urls) {
        backgroundUrls[url] = {
            lastUsed: new Date().toString(),
            format: formatFromFileExt(url),
            state: initialState,
        }
    }

    return backgroundUrls
}

async function checkUrlInfos(backgroundUrls: Local['backgroundUrls']): Promise<void> {
    const entries = Object.entries(backgroundUrls)

    for (const [url] of entries) {
        highlightUrlsEditorLine(url, 'LOADING')
    }

    for (const [url, item] of entries) {
        const infos = await getUrlInfos(url)

        item.state = infos.state
        item.format = infos.format
        item.duration = infos.duration
        backgroundUrls[url] = item

        highlightUrlsEditorLine(url, item.state)
        storage.local.set({ backgroundUrls: backgroundUrls })
    }
}

async function getUrlInfos(item: string): Promise<UrlInfos> {
    const isVideo = () => type.includes('video/')
    const isMedia = () => type.startsWith('video/') || type.startsWith('image/')

    const infos: UrlInfos = {
        'format': formatFromFileExt(item),
        'state': 'NONE',
        'needsProxy': false,
    }

    let type = ''
    let resp: Response
    let url: URL

    // 1. Check URL validity first

    try {
        url = new URL(item)
    } catch (_) {
        infos.state = 'NOT_URL'
        return infos
    }

    // 2a. Try to load content as is

    try {
        resp = await fetch(url)
        type = resp.headers.get('content-type') ?? ''

        if (isMedia()) {
            infos.state = 'OK'
        } else {
            infos.state = 'NOT_MEDIA'
            return infos
        }
    } catch (_) {
        // 2b. Load content using Bonjourr proxy (removes CORS)

        try {
            infos.needsProxy = true
            resp = await fetch(`https://services.bonjourr.fr/backgrounds/proxy/${url}`)
            type = resp.headers.get('content-type') ?? ''

            if (isMedia()) {
                infos.state = 'OK'
            } else {
                infos.state = 'NOT_MEDIA'
                return infos
            }
        } catch (_) {
            infos.state = 'CANT_REACH'
            return infos
        }
    }

    // 3. Find correct media format

    if (isVideo()) {
        infos.format = 'video'
    } else {
        infos.format = 'image'
    }

    // 4. If video detected, retrieve duration

    if (infos.format === 'video') {
        const video = document.createElement('video')

        infos.duration = await new Promise((resolve, reject) => {
            setTimeout(() => reject(), 5000)
            video.onloadedmetadata = () => resolve(Math.floor(video.duration))
            video.src = item
        })

        if (!infos.duration) {
            infos.state = 'LOADING'
            return infos
        }
    }

    // 4. Return infos

    return infos
}

function formatFromFileExt(url: string): 'image' | 'video' {
    url = url.trimEnd()

    if (url.endsWith('mp4') || url.endsWith('webm')) {
        return 'video'
    } else {
        return 'image'
    }
}
