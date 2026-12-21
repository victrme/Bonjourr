import { getLinksInFolder, getLinksInGroup } from './helpers.ts'
import { openContextMenu } from '../contextmenu.ts'
import { initblocks } from './index.ts'
import { startDrag } from './drag.ts'

import { transitioner } from '../../utils/transitioner.ts'
import { tradThis } from '../../utils/translations.ts'
import { storage } from '../../storage.ts'

import type { LinkGroups, Sync } from '../../../types/sync.ts'

const domlinkblocks = document.getElementById('linkblocks') as HTMLDivElement

export function initGroups(data: Sync, init?: true): void {
    if (!init) {
        for (const node of document.querySelectorAll('#link-mini button')) {
            node.remove()
        }
    }

    createGroups(data.linkgroups)

    // navigating through groups with scroll wheel
    const linkMini = document.querySelector('#link-mini')
    linkMini?.removeEventListener('wheel', onWheelGroup)

    if (data.advanced.mouseWheelOnGroups) {
        linkMini?.addEventListener('wheel', onWheelGroup, { passive: false })
    }
}

function onWheelGroup(event: Event): void {
    changeGroup(event)
    event.preventDefault()
}

function createGroups(linkgroups: LinkGroups): void {
    const { groups, pinned, synced, selected } = linkgroups

    for (const group of [...groups, '+']) {
        const button = document.createElement('button')
        const isTopSite = group === 'topsites'
        const isDefault = group === 'default'
        const isAddMore = group === '+'

        if (pinned.includes(group)) {
            continue
        }

        button.textContent = group
        button.dataset.group = group
        button.classList.add('link-title')
        button.classList.toggle('selected-group', group === selected)
        button.classList.toggle('synced', synced.includes(group))

        if (isTopSite) {
            button.textContent = tradThis('Most visited')
            button.classList.add('topsites-title')
        }

        if (isDefault) {
            button.textContent = tradThis('Default group')
        }

        if (isAddMore) {
            button.classList.add('add-group')
            button.addEventListener('click', openContextMenu)
        } else {
            button.addEventListener('click', changeGroup)
            button.addEventListener('pointerdown', startDrag)
        }

        document.querySelector('#link-mini div')?.appendChild(button)
    }

    domlinkblocks?.classList.toggle('with-groups', linkgroups.on)
}

function changeGroup(event: Event): void {
    let button: HTMLButtonElement

    if (event.type === 'wheel') {
        // all the selectable group buttons
        const buttons = Array.from(
            document.querySelectorAll<HTMLButtonElement>('.link-title:not(.add-group)[data-group]'),
        )

        // gets the index of the currently selected group
        const index = buttons.findIndex((btn) => btn.classList.contains('selected-group'))

        button = buttons[
            // unsmooth brain thing to get the index for the previous/next button
            (index + ((event as WheelEvent).deltaY > 0 ? 1 : -1) + buttons.length) % buttons.length
        ]
    } else { // click event (probably)
        button = event.currentTarget as HTMLButtonElement
    }

    const transition = transitioner()

    if (document.querySelector('.link-group.in-folder') || button.classList.contains('selected-group')) {
        return
    }

    transition.first(hideCurrentGroup)
    transition.after(recreateLinksFromNewGroup)
    transition.finally(showNewGroup)
    transition.transition(100)

    async function recreateLinksFromNewGroup(): Promise<void> {
        const buttons = document.querySelectorAll<HTMLElement>('#link-mini button')
        const data = await storage.sync.get()
        const group = button.dataset.group ?? data.linkgroups.groups[0]

        for (const div of buttons) {
            div.classList.remove('selected-group')
        }

        button.classList.add('selected-group')
        data.linkgroups.selected = group
        await storage.sync.set(data)

        initblocks(data)
    }

    function hideCurrentGroup(): void {
        domlinkblocks.classList.remove('in-folder')
        domlinkblocks.classList.add('hiding')
    }

    function showNewGroup(): void {
        domlinkblocks.classList.remove('hiding')
    }
}

// Updates

export function toggleGroups(on: boolean, data: Sync): Sync {
    domlinkblocks?.classList.toggle('with-groups', on)
    data.linkgroups.on = on
    return data
}

export function changeGroupTitle(title: { old: string; new: string }, data: Sync): Sync {
    const index = data.linkgroups.groups.indexOf(title.old)

    if (index === -1) {
        return data
    }

    for (const link of getLinksInGroup(data, title.old)) {
        data[link._id] = {
            ...link,
            parent: title.new,
        }
    }

    data.linkgroups.groups[index] = title.new
    data.linkgroups.selected = title.new
    initGroups(data)
    return data
}

export function addGroup(groups: { title: string; sync?: boolean }[], data: Sync): Sync {
    for (const { title, sync } of groups) {
        const isReserved = title === 'default' || title === '+'
        const isAlreadyUsed = data.linkgroups.groups.includes(title)

        if (isReserved || isAlreadyUsed) {
            return data
        }

        for (const link of getLinksInGroup(data, '+')) {
            data[link._id] = {
                ...link,
                parent: title,
            }
        }

        data.linkgroups.selected = title
        data.linkgroups.groups.push(title)

        if (sync) {
            data.linkgroups.synced.push(title)
        }
    }

    initGroups(data)
    initblocks(data)
    return data
}

export async function deleteGroup(group: string, data: Sync): Promise<Sync> {
    const { groups, pinned, synced, selected } = data.linkgroups

    const isBroken = groups.indexOf(group) === -1
    const isMinimum = groups.length === 1

    if (isMinimum || isBroken) {
        return data
    }

    for (const link of getLinksInGroup(data, group)) {
        if (link.folder) {
            for (const child of getLinksInFolder(data, link._id)) {
                delete data[child._id]
            }
        }

        delete data[link._id]
    }

    data.linkgroups.pinned = pinned.filter((p) => p !== group)
    data.linkgroups.synced = synced.filter((g) => g !== group)
    data.linkgroups.groups = groups.filter((g) => g !== group)
    data.linkgroups.selected = group === selected || pinned.includes(group) ? data.linkgroups.groups[0] : selected

    if (groups.length === 2) {
        data.linkgroups.pinned = []
    }

    await storage.sync.clear()
    initblocks(data)
    initGroups(data)
    return data
}

export function moveGroups(mini: string[], data: Sync): Sync {
    const userMini = mini.filter((name) => name !== '+')

    data.linkgroups.groups = data.linkgroups.pinned.concat(userMini)
    initGroups(data)

    return data
}

export async function togglePinGroup(group: string, action: 'pin' | 'unpin'): Promise<void> {
    const data = await storage.sync.get()
    const { groups, pinned } = data.linkgroups

    if (action === 'pin') {
        data.linkgroups.pinned.push(group)
    }
    if (action === 'unpin') {
        data.linkgroups.pinned = pinned.filter((pinned) => pinned !== group)
    }

    if (group === data.linkgroups.selected) {
        const unpinned = groups.filter((id) => pinned.includes(id) === false)
        data.linkgroups.selected = unpinned[0]
    }

    await storage.sync.set(data)

    initblocks(data)
    initGroups(data)
}
