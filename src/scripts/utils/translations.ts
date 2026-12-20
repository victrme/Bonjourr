import { storage } from '../storage.ts'
import { siteLangs } from '../langs.ts'

import type { Local, Translations } from '../../types/local.ts'

type TranslationScope = 'interface' | 'settings' | 'all'

const translationScopes: Record<TranslationScope, string> = {
    interface: ':is(#show-settings, #contextmenu, #interface)',
    settings: '#settings',
    all: ':is(#show-settings, #contextmenu, #interface, #settings)',
}

let trns: Translations | undefined
let currentTrnsLang = 'en'

export async function setTranslationCache(language: string, local?: Local): Promise<void> {
    const lang = countryCodeToLanguageCode(language)

    if (lang === 'en') {
        await storage.local.remove('translations')
        trns = undefined
        return
    }

    const cachedLang = local?.translations?.lang
    const useCache = local && cachedLang === lang

    if (useCache) {
        trns = local.translations
    } else {
        trns = await (await fetch(`../../_locales/${lang}/translations.json`)).json()
        await storage.local.set({ translations: trns })
    }

    currentTrnsLang = lang
}

export function traduction(scope: Element | null, lang = 'en'): void {
    if (lang === 'en') {
        return
    }

    if (trns) {
        const dom = scope ?? document.body
        const tags = dom.querySelectorAll('.trn')
        let text: string

        for (const tag of tags) {
            text = tag.textContent?.trim() ?? ''
            tag.textContent = (trns[text] as string) ?? text
        }
    }

    document.documentElement.setAttribute('lang', lang)
    currentTrnsLang = lang
}

export async function toggleTraduction(lang: string): Promise<void> {
    const tags = document.querySelectorAll('.trn')
    const toggleDict: { [key: string]: string } = {}
    const currentDict = { ...trns }
    let text: string

    await setTranslationCache(lang)
    const newDict: Translations | undefined = (await storage.local.get('translations')).translations

    // old lang is 'en'
    if (newDict && currentDict?.lang === undefined) {
        for (const key of Object.keys(newDict)) {
            currentDict[key] = key
        }
    }

    // {en: fr} & {en: sv} ==> {fr: sv}
    for (const [key, val] of Object.entries(currentDict)) {
        if (lang === 'en') {
            toggleDict[val] = key
        } else if (newDict) {
            toggleDict[val] = newDict[key]
        }
    }

    for (const tag of tags) {
        text = tag.textContent ?? ''
        tag.textContent = toggleDict[text] ?? text
    }

    currentTrnsLang = lang
}

export function getLang(): string {
    return currentTrnsLang
}

export function tradThis(str: string): string {
    return trns ? (trns[str] ?? str) : str
}

// takes titles, translates them and sets them as aria-labels
export function translateAriaLabels(scope: keyof typeof translationScopes): void {
    for (
        const element of document.querySelectorAll<HTMLElement>(
            `${translationScopes[scope]} [title]`,
        )
    ) {
        const title = element.dataset.originalTitle ?? element.getAttribute('title') ?? ''

        element.dataset.originalTitle = title
        element.setAttribute('title', tradThis(title))
        element.setAttribute('aria-label', tradThis(title))
    }
}

export function countryCodeToLanguageCode(lang: string): string {
    let sanitizedLang = lang

    if (lang.includes('ES')) {
        sanitizedLang = 'es'
    }
    if (lang === 'gr') {
        sanitizedLang = 'el'
    }
    if (lang === 'jp') {
        sanitizedLang = 'ja'
    }
    if (lang === 'cz') {
        sanitizedLang = 'cs'
    }

    sanitizedLang = sanitizedLang.replace('_', '-')

    return sanitizedLang
}

// returns the needed lang code for the site URLs
export function getLangForSite(): string {
    return siteLangs[currentTrnsLang] ?? 'en'
}
