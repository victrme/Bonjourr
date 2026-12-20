import {
    addOverlay,
    interfaceFade,
    removeOverlay,
    removeSelection,
    setAlign,
    setAllAligns,
    setGridAreas,
} from './dom.ts'
import { toggleWidget, toggleWidgetInSettings, toggleWidgetOnInterface } from './widgets.ts'
import {
    alignButtons,
    gridButtons,
    layoutButtons,
    resetButton,
    showSpanButtons,
    spanButtons,
    toolboxEvents,
} from './toolbox.ts'

import { onSettingsLoad } from '../../utils/onsettingsload.ts'
import { transitioner } from '../../utils/transitioner.ts'
import { SYNC_DEFAULT } from '../../defaults.ts'
import { tradThis } from '../../utils/translations.ts'
import { storage } from '../../storage.ts'
import { quotes } from '../quotes.ts'

import {
    addGridWidget,
    getGridWidgets,
    getLayout,
    getWidgetsStorage,
    gridFind,
    gridParse,
    gridStringify,
    isEditing,
    isRowEmpty,
    spansInGridArea,
    updateWidgetsStorage,
} from './helpers.ts'

import type { Move, MoveLayout, Sync } from '../../../types/sync.ts'
import type { Widgets } from '../../../types/shared.ts'

type UpdateMove = {
    widget?: [Widgets, boolean]
    span?: 'col' | 'row'
    reset?: true
    toggle?: boolean
    box?: string
    text?: string
    layout?: string
    select?: string
    overlay?: boolean
    grid?: {
        x?: string
        y?: string
    }
}

const dominterface = document.querySelector<HTMLElement>('#interface')
let widget: Widgets | undefined

export function moveElements(init?: Move, events?: UpdateMove): void {
    if (!(init || events)) {
        updateMoveElement({ reset: true })
        return
    }

    if (events) {
        updateMoveElement(events)
        return
    }

    if (init) {
        const { grid, items } = getLayout(init)

        setAllAligns(items)
        setGridAreas(gridStringify(grid))
        onSettingsLoad(() => {
            toolboxEvents()
            showSpanButtons(init.selection)
        })
    }
}

export async function updateMoveElement(event: UpdateMove): Promise<void> {
    const data = await storage.sync.get()

    if (!data.move) {
        data.move = structuredClone(SYNC_DEFAULT.move)
    }

    if (event.grid) {
        await gridChange(data.move, event.grid)
    }
    if (event.span) {
        await toggleGridSpans(data.move, event.span)
    }
    if (event.layout) {
        await layoutChange(data, event.layout)
    }
    if (event.reset) {
        await layoutReset(data)
    }
    if (event.widget) {
        await toggleWidget(data, event.widget)
    }
    if (event.select) {
        elementSelection(data.move, event.select)
    }
    if (event.box !== undefined) {
        await alignChange(data.move, event.box, 'box')
    }
    if (event.text !== undefined) {
        await alignChange(data.move, event.text, 'text')
    }
    if (event.toggle !== undefined) {
        toggleMoveStatus(data, event.toggle)
    }
    if (event.overlay !== undefined) {
        pageWidthOverlay(data.move, event.overlay)
    }
}

async function gridChange(move: Move, gridpos: { x?: string; y?: string }): Promise<void> {
    if (!widget) {
        return
    }

    // Get button move amount
    const y = Number.parseInt(gridpos?.y || '0')
    const x = Number.parseInt(gridpos?.x || '0')

    const layout = getLayout(move)
    const positions = gridFind(layout.grid, widget)
    const affectedIds: Widgets[] = []
    let grid = layout.grid

    // step 0: Adds new line
    const isGridOverflowing = positions.some(([col]) => grid[col + y] === undefined)

    if (isGridOverflowing) {
        if (move.selection === 'single') {
            grid.push(['.'])
        }
        if (move.selection === 'double') {
            grid.push(['.', '.'])
        }
        if (move.selection === 'triple') {
            grid.push(['.', '.', '.'])
        }
    }

    // step 1: Find elements affected by grid change
    for (const [col, row] of positions) {
        const newposition = grid[row + y][col + x]

        if (newposition !== '.') {
            affectedIds.push(newposition as Widgets)
        }
    }

    // step 2: remove conflicting fillings on affected elements
    for (const id of affectedIds) {
        if (gridFind(grid, id).length > 1) {
            grid = spansInGridArea(grid, id, { remove: true })
        }
    }

    // step 3: replace all active position with affected
    for (const [col, row] of positions) {
        const newRow = Math.min(Math.max(row + y, 0), grid.length - 1)
        const newCol = Math.min(Math.max(col + x, 0), grid[0].length - 1)

        const tempItem = grid[row][col]
        grid[row][col] = grid[newRow][newCol]
        grid[newRow][newCol] = tempItem
    }

    // step 4: remove empty lines
    for (let i = 0; i < grid.length; i++) {
        if (isRowEmpty(grid, i)) {
            grid.splice(i, 1)
        }
    }

    // step 5: profit ??????????????
    layout.grid = grid
    move.layouts[move.selection] = layout
    await storage.sync.set({ move: move })

    setGridAreas(grid)
    gridButtons(widget)
}

async function alignChange(move: Move, value: string, type: 'box' | 'text'): Promise<void> {
    if (!widget) {
        return
    }

    const layout = getLayout(move)
    const align = layout.items[widget] ?? { box: '', text: '' }

    if (type === 'box') {
        align.box = value
    }
    if (type === 'text') {
        align.text = value
    }

    layout.items[widget] = align
    move.layouts[move.selection] = layout
    await storage.sync.set({ move: move })

    alignButtons(align)
    setAlign(widget, align)
}

async function layoutChange(data: Sync, column: string): Promise<void> {
    if (column === data.move.selection) {
        return
    }

    const quotesWereEnabled = data.quotes.on

    // Only update selection if coming from user
    if (column === 'single' || column === 'double' || column === 'triple') {
        data.move.selection = column
    }

    const layout = getLayout(data)
    const widgetsInGrid = getGridWidgets(gridStringify(layout.grid))

    const list: [Widgets, boolean][] = [
        ['time', widgetsInGrid.includes('time')],
        ['main', widgetsInGrid.includes('main')],
        ['notes', widgetsInGrid.includes('notes')],
        ['quotes', widgetsInGrid.includes('quotes')],
        ['pomodoro', widgetsInGrid.includes('pomodoro')],
        ['searchbar', widgetsInGrid.includes('searchbar')],
        ['quicklinks', widgetsInGrid.includes('quicklinks')],
    ]

    const newdata = updateWidgetsStorage(list, data)
    await storage.sync.set(newdata)

    const interfaceTransition = transitioner()

    interfaceTransition.first(() => {
        interfaceFade('out')
    })

    interfaceTransition.after(() => {
        const layout = getLayout(newdata)
        setAllAligns(layout.items)
        setGridAreas(layout.grid)
        layoutButtons(newdata.move.selection)
        showSpanButtons(newdata.move.selection)
        removeSelection()

        toggleWidgetInSettings(list)
        toggleWidgetOnInterface(list)

        if (!quotesWereEnabled && newdata.quotes.on) {
            storage.local.get(['quotesCache', 'userQuoteSelection']).then((local) => {
                quotes({ sync: newdata, local })
            })
        }

        if (widget) {
            gridButtons(widget)
            alignButtons(layout.items[widget])
        }
    })

    interfaceTransition.finally(() => {
        interfaceFade('in')
    })

    interfaceTransition.transition(200)
}

async function layoutReset(data: Sync): Promise<void> {
    const enabledWidgets = getWidgetsStorage(data)
    let grid = ''

    if (resetButton() === false) {
        return
    }

    for (const id of enabledWidgets) {
        grid = addGridWidget(grid, id, data.move.selection)
    }

    data.move.layouts[data.move.selection] = {
        grid: gridParse(grid),
        items: {} as MoveLayout['items'],
    }

    await storage.sync.set(data)

    removeSelection()
    setGridAreas(grid)
    setAllAligns({
        quicklinks: undefined,
        main: undefined,
        time: undefined,
        notes: undefined,
        searchbar: undefined,
        quotes: undefined,
        pomodoro: undefined,
    })
}

function elementSelection(move: Move, select: string): void {
    removeSelection()

    // Remove selection modifiers and quit if failed to get id
    if (!(isEditing() && select)) {
        return
    }

    widget = select as Widgets

    alignButtons(getLayout(move).items[widget])
    spanButtons(widget)
    gridButtons(widget)

    document.getElementById(`ove-overlay-${widget}`)?.classList.add('selected')
    document.getElementById('element-mover')?.classList.add('active')
}

function toggleMoveStatus(data: Sync, force?: boolean): void {
    const mover = document.getElementById('element-mover') as HTMLElement
    const bEditmove = document.getElementById('b_editmove') as HTMLButtonElement
    const isEditing = dominterface?.classList.contains('move-edit')
    const hasOverlay = document.querySelector('.move-overlay') === null

    const state = force ?? !isEditing

    if (!state) {
        bEditmove.textContent = tradThis('Open')
        dominterface?.classList.remove('move-edit')
        mover.classList.add('hidden')
        removeOverlay()
    } //
    else if (hasOverlay) {
        bEditmove.textContent = tradThis('Close')
        dominterface?.classList.add('move-edit')
        mover.classList.remove('hidden')
        for (const id of getWidgetsStorage(data)) {
            addOverlay(id)
        }
    }

    mover?.classList.remove('active')
    removeSelection()
}

async function toggleGridSpans(move: Move, dir: 'col' | 'row'): Promise<void> {
    if (!widget) {
        return
    }

    const layout = getLayout(move)
    const gridWithSpan = spansInGridArea(layout.grid, widget, { toggle: dir })

    move.layouts[move.selection] = {
        items: layout.items,
        grid: gridWithSpan,
    }

    await storage.sync.set({ move: move })

    setGridAreas(gridWithSpan)
    gridButtons(widget)
    spanButtons(widget)
}

function pageWidthOverlay(move: Move, overlay?: boolean): void {
    const isEditing = document.getElementById('interface')?.classList?.contains('move-edit')
    const hasOverlays = document.querySelector('.move-overlay')

    if (!isEditing && overlay === false) {
        removeOverlay()
        return
    }

    if (!hasOverlays) {
        const layout = getLayout(move)
        const grid = gridStringify(layout.grid)
        const ids = getGridWidgets(grid)

        for (const id of ids) {
            addOverlay(id as Widgets)
        }
    }
}
