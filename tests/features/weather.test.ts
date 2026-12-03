import { assertEquals } from '@std/assert'
import '../init.ts'

import type { LastWeather } from '../../src/types/local.ts'
import type { SimpleWeather } from '../../src/types/shared.ts'
import type { Weather } from '../../src/types/sync.ts'

document.body.innerHTML = `
    <a id="weather" class="wait init" rel="noreferrer">
        <p id="description" data-hide="weatherdesc">
            <span id="current">
                <span id="current-desc"></span>
                <span id="current-temp">
                    <span id="current-a"></span>
                    <span class="temp" id="current-temp-a">
                        <span class="temp-value"></span>
                        <span class="temp-unit"></span>
                    </span>
                    <span id="current-b"></span>
                    <span class="temp" id="current-temp-b">
                        <span class="temp-value"></span>
                        <span class="temp-unit"></span>
                    </span>
                </span>
                <span id="forecast">
                    <span id="forecast-a"></span>
                    <span class="temp">
                        <span class="temp-value"></span>
                        <span class="temp-unit"></span>
                    </span>
                    <span id="forecast-b"></span>
                </span>
            </span>
            <span id="dotContainer"></span>
        </p>
        <div id="tempContainer" data-hide="weathericon">
            <svg class="weather-icon" aria-hidden="true">
                <use href="src/assets/interface/weather-sprites.svg#weather-day-overcastclouds"></use>
            </svg>
            <span class="temp"><span class="temp-value"></span><span class="temp-unit"></span></span>
        </div>
    </a>
`

const { weatherCacheControl } = await import('../../src/scripts/features/weather/request.ts')
const { SYNC_DEFAULT } = await import('../../src/scripts/defaults.ts')
const { storage } = await import('../../src/scripts/storage.ts')

const currentDesc = document.getElementById('current-desc') as HTMLElement
const currentTempA = document.querySelector<HTMLElement>('#current-temp-a .temp-value') as HTMLElement

// Cache older than an hour, a refresh is due
const staleWeather: LastWeather = {
    temp: 12.6,
    forecasted_timestamp: 0,
    forecasted_high: 15,
    feels_like: 11.2,
    sunrise: 420,
    sunset: 1320,
    icon_id: 'overcastclouds',
    description: 'overcast clouds',
    timestamp: Date.now() - 7200000,
    link: '',
}

// Answer of weather.bonjourr.fr, see SimpleWeather in src/types/shared.ts
const fetchedWeather: SimpleWeather = {
    meta: {
        url: 'https://www.accuweather.com/',
        lang: 'en',
        provider: 'accuweather',
    },
    geo: {
        lat: 30.59,
        lon: 114.3,
        city: 'Wuhan',
        country: 'China',
    },
    now: {
        icon: 'clearsky',
        temp: 21.3,
        feels: 20.1,
        description: 'clear sky',
    },
    sun: {
        rise: [6, 30],
        set: [18, 10],
    },
    daily: [
        { time: '2026-12-03', high: 16, low: 5 },
        { time: '2026-12-04', high: 15, low: 4 },
    ],
}

const failedRequests: [string, (call: number) => Response | Promise<Response>][] = [
    ['an error status', () => new Response(null, { status: 503 })],
    ['an empty response body', () => new Response('')],
    ['a network error', () => Promise.reject(new Error('Cannot reach weather service'))],
]

for (const [failure, respond] of failedRequests) {
    testWeather(
        `Shows the cached weather when the request fails with ${failure}`,
        respond,
        async (weather, stale, requests) => {
            await weatherCacheControl(weather, stale)

            assertEquals(requests.length, 1)
            assertEquals(currentDesc.textContent, 'Overcast clouds. ')
            assertEquals(currentTempA.textContent, '12°')
        },
    )
}

testWeather(
    'Fetches, displays and caches fresh weather',
    () => Response.json(fetchedWeather),
    async (weather, stale, requests) => {
        await weatherCacheControl(weather, stale)

        assertEquals(requests.length, 1)
        assertEquals(currentDesc.textContent, 'Clear sky. ')
        assertEquals(currentTempA.textContent, '21°')
        assertEquals((await storage.local.get('lastWeather')).lastWeather?.description, 'clear sky')
    },
)

testWeather(
    'Fetches fresh weather on the next refresh after a failed request',
    (call) => (call === 1 ? new Response(null, { status: 503 }) : Response.json(fetchedWeather)),
    async (weather, stale, requests) => {
        await weatherCacheControl(weather, stale)
        assertEquals(currentDesc.textContent, 'Overcast clouds. ')

        await weatherCacheControl(weather, stale)

        assertEquals(requests.length, 2)
        assertEquals(currentDesc.textContent, 'Clear sky. ')
        assertEquals(currentTempA.textContent, '21°')
    },
)

testWeather(
    'Shows the cached weather without a request when offline',
    () => new Response(null, { status: 503 }),
    async (weather, stale, requests) => {
        Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })

        try {
            await weatherCacheControl(weather, stale)
        } finally {
            Reflect.deleteProperty(navigator, 'onLine')
        }

        assertEquals(requests, [])
        assertEquals(currentDesc.textContent, 'Overcast clouds. ')
        assertEquals(currentTempA.textContent, '12°')
    },
)

testWeather(
    'Returns silently on first start when the request fails',
    () => new Response(null, { status: 503 }),
    async (weather, _stale, requests) => {
        storage.local.remove('lastWeather')

        await weatherCacheControl(weather)
        await new Promise((resolve) => setTimeout(resolve, 0))

        assertEquals(requests.length, 1)
        assertEquals(currentDesc.textContent, '')
        assertEquals((await storage.local.get('lastWeather')).lastWeather, undefined)
    },
)

function testWeather(
    name: string,
    respond: (call: number) => Response | Promise<Response>,
    run: (weather: Weather, stale: LastWeather, requests: string[]) => Promise<void>,
): void {
    Deno.test({
        name,
        sanitizeOps: false,
        sanitizeResources: false,
        fn: async () => {
            const weather = structuredClone(SYNC_DEFAULT.weather)
            const stale = structuredClone(staleWeather)
            const requests: string[] = []
            const originalFetch = globalThis.fetch

            localStorage.clear()
            storage.type.init()
            storage.local.set({ lastWeather: stale })
            currentDesc.textContent = ''
            currentTempA.textContent = ''

            globalThis.fetch = (input) => {
                requests.push(input instanceof Request ? input.url : input.toString())
                return Promise.resolve(respond(requests.length))
            }

            try {
                await run(weather, stale, requests)
            } finally {
                globalThis.fetch = originalFetch
            }
        },
    })
}
