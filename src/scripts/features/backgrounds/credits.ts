import { getBackgroundUrl, isUrlInCollection, toggleBackgroundUrl } from './urls.ts'
import { tradThis } from '../../utils/translations.ts'
import { onclickdown } from 'clickdown/mod'
import { storage } from '../../storage.ts'

import type { Backgrounds } from '../../../types/sync.ts'
import type { Background } from '../../../types/shared.ts'

let currentBackground: Background | undefined
let urlButtonUpdateId = 0
let urlCollectionEventsInitialized = false

export function initUrlCollectionButton(): void {
    if (!urlCollectionEventsInitialized) {
        urlCollectionEventsInitialized = true
        document.addEventListener('urlscollectionchange', () => {
            void updateUrlCollectionButton(currentBackground)
        })
    }

    const button = document.getElementById('b_interface-background-url')
    const confirmYes = document.getElementById('b_interface-background-url-confirm-yes')
    const confirmNo = document.getElementById('b_interface-background-url-confirm-no')

    if (button && !button.dataset.urlCollectionInitialized) {
        button.dataset.urlCollectionInitialized = 'true'
        onclickdown(button, () => {
            if (button.classList.contains('in-collection')) {
                void handleInCollectionClick(button)
                return
            }

            hideUrlCollectionConfirmation()
            void toggleCurrentUrlCollection()
        })
    }

    if (confirmYes && !confirmYes.dataset.urlCollectionInitialized) {
        confirmYes.dataset.urlCollectionInitialized = 'true'
        onclickdown(confirmYes, () => {
            hideUrlCollectionConfirmation()
            void toggleCurrentUrlCollection()
        })
    }

    if (confirmNo && !confirmNo.dataset.urlCollectionInitialized) {
        confirmNo.dataset.urlCollectionInitialized = 'true'
        onclickdown(confirmNo, () => {
            hideUrlCollectionConfirmation()
        })
    }
}

export function toggleCredits(backgrounds: Backgrounds): void {
    const domcontainer = document.getElementById('credit-container')
    const domcredit = document.getElementById('credit')
    const domsave = document.getElementById('a_interface-background-download')

    switch (backgrounds.type) {
        case 'color': {
            domcontainer?.classList.remove('shown')
            return
        }

        case 'urls': {
            domcontainer?.classList.add('shown')
            domcredit?.classList.remove('hidden')
            domsave?.classList.add('hidden')
            break
        }

        case 'files': {
            domcontainer?.classList.add('shown')
            domcredit?.classList.add('hidden')
            domsave?.classList.add('hidden')
            hideUrlCollectionButton()
            break
        }

        case 'videos': {
            domcontainer?.classList.add('shown')
            domcredit?.classList.remove('hidden')
            domsave?.classList.add('hidden')
            break
        }

        default: {
            domcontainer?.classList.add('shown')
            domcredit?.classList.remove('hidden')
            domsave?.classList.remove('hidden')
        }
    }
}

export function updateCredits(image?: Background): void {
    currentBackground = image
    initUrlCollectionButton()
    void updateUrlCollectionButton(image)

    const domcontainer = document.getElementById('credit-container')
    const domcredit = document.getElementById('credit')
    const domsave = document.getElementById('download-background')
    const urlButton = document.getElementById('b_interface-background-url')
    const urlConfirm = document.getElementById('credit-url-confirm')

    if (!(domcontainer && domcredit)) {
        return
    }

    if (!image?.page || !image?.username) {
        domcredit.textContent = ''
        appendUrlCollectionControls(domcredit, urlButton, urlConfirm)
        return
    }

    if (image?.format === 'video') {
        const dompage = document.createElement('a')
        dompage.textContent = tradThis(`Video by ${image.username}`)
        dompage.href = image.page
        domcredit.textContent = ''
        domcredit.append(dompage)
        appendUrlCollectionControls(domcredit, urlButton, urlConfirm)
        return
    }

    const hasLocation = image.city || image.country
    let exif = ''
    let credits = ''

    if (image.exif) {
        const { iso, model, aperture, exposure_time, focal_length } = image.exif

        // ⚠️ In this order !
        if (model) {
            exif += `${model} - `
        }
        if (aperture) {
            exif += `f/${aperture} `
        }
        if (exposure_time) {
            exif += `${exposure_time}s `
        }
        if (iso) {
            exif += `${iso}ISO `
        }
        if (focal_length) {
            exif += `${focal_length}mm`
        }
    }

    if (hasLocation) {
        const city = image.city || ''
        const country = image.country || ''
        const comma = city && country ? ', ' : ''
        credits = `${city}${comma}${country} <name>`
    } else {
        credits = tradThis('Photo by <name>')
    }

    const [location, rest] = credits.split(' <name>')
    const domlocation = document.createElement('a')
    const domspacer = document.createElement('span')
    const domrest = document.createElement('span')
    const domartist = document.createElement('a')
    const domexif = document.createElement('p')

    domexif.className = 'exif'
    domexif.textContent = exif
    domlocation.textContent = location
    domartist.textContent = image.username.slice(0, 1).toUpperCase() + image.username.slice(1)
    domspacer.textContent = hasLocation ? ' - ' : ' '
    domrest.textContent = rest

    if (image.page.includes('unsplash')) {
        domlocation.href = `${image.page}?utm_source=Bonjourr&utm_medium=referral`
        domartist.href = `https://unsplash.com/@${image.username}?utm_source=Bonjourr&utm_medium=referral`
    } else {
        domlocation.href = image.page
    }

    domcredit.textContent = ''
    domcredit.append(domexif, domlocation, domspacer, domartist, domrest)
    appendUrlCollectionControls(domcredit, urlButton, urlConfirm)

    if (image.download && domsave) {
        domsave.dataset.downloadUrl = image.download
    }
}

function appendUrlCollectionControls(
    domcredit: HTMLElement,
    button: HTMLElement | null,
    confirm: HTMLElement | null,
): void {
    if (button) {
        domcredit.append(button)
    }

    if (confirm) {
        domcredit.append(confirm)
    }
}

export async function updateUrlCollectionButton(background?: Background): Promise<void> {
    const button = document.querySelector<HTMLButtonElement>('#b_interface-background-url')
    const updateId = ++urlButtonUpdateId
    const url = getBackgroundUrl(background)

    hideUrlCollectionConfirmation()

    if (!button) {
        return
    }

    if (!url) {
        hideUrlCollectionButton()
        return
    }

    button.dataset.url = url

    const sync = await storage.sync.get('backgrounds')

    if (updateId !== urlButtonUpdateId) {
        return
    }

    const isInCollection = isUrlInCollection(sync.backgrounds, url)
    const label = tradThis(isInCollection ? 'Remove from URL collection' : 'Add to URL collection')

    button.classList.remove('hidden')
    button.classList.toggle('in-collection', isInCollection)
    button.title = label
    button.setAttribute('aria-label', label)
}

function hideUrlCollectionButton(): void {
    const button = document.querySelector<HTMLButtonElement>('#b_interface-background-url')

    urlButtonUpdateId++
    hideUrlCollectionConfirmation()
    button?.classList.add('hidden')
    button?.classList.remove('in-collection')
    button?.removeAttribute('data-url')
}

async function handleInCollectionClick(button: HTMLElement): Promise<void> {
    const sync = await storage.sync.get('backgrounds')

    if (!button.classList.contains('in-collection')) {
        return
    }

    if (sync.backgrounds.type === 'urls') {
        showUrlCollectionConfirmation()
        return
    }

    hideUrlCollectionConfirmation()
    await toggleCurrentUrlCollection()
}

function showUrlCollectionConfirmation(): void {
    document.getElementById('credit-url-confirm')?.classList.remove('hidden')
}

function hideUrlCollectionConfirmation(): void {
    document.getElementById('credit-url-confirm')?.classList.add('hidden')
}

async function toggleCurrentUrlCollection(): Promise<void> {
    const button = document.querySelector<HTMLButtonElement>('#b_interface-background-url')

    if (!button || button.hasAttribute('disabled')) {
        return
    }

    const background = currentBackground

    if (!background || !getBackgroundUrl(background)) {
        return
    }

    button.setAttribute('disabled', '')

    try {
        await toggleBackgroundUrl(background)
    } finally {
        button.removeAttribute('disabled')
        await updateUrlCollectionButton(currentBackground)
    }
}
