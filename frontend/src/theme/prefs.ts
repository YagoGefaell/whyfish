import { useSyncExternalStore } from 'react'
import { uiApi, type BoardTheme, type PieceSet, type UiSettings } from '../api/ui'

/**
 * Interface preferences (phase 6.5): colour mode, board, piece set, sound and motion. Stored in
 * the backend (Ajustes); a copy in localStorage paints the right colours before the API
 * answers. Applying them sets `data-mode`, `data-board` and `data-motion` on <html> (tokens.css
 * and the effects follow) and re-renders the boards (usePrefs), which need the piece set and
 * literal arrow colours.
 */

export const BOARDS: readonly BoardTheme[] = ['brown', 'blue', 'gray', 'wood', 'slate']
export const PIECE_SETS: readonly PieceSet[] = ['cburnett', 'mpchess', 'chessnut', 'rhosgfx']

export const BOARD_LABEL: Record<BoardTheme, string> = {
  brown: 'Marrón clásico',
  blue: 'Azul',
  gray: 'Gris',
  wood: 'Madera clara',
  slate: 'Pizarra',
}

export const PIECE_LABEL: Record<PieceSet, string> = {
  cburnett: 'Cburnett',
  mpchess: 'MPChess',
  chessnut: 'Chessnut',
  rhosgfx: 'RhosGFX',
}

export const DEFAULT_PREFS: UiSettings = {
  color_mode: 'system',
  board: 'brown',
  pieces: 'cburnett',
  sound: true,
  volume: 70,
  reduced_motion: false,
}

const CACHE_KEY = 'whyfish-ui'
const LIGHT_QUERY = '(prefers-color-scheme: light)'
const REDUCED_QUERY = '(prefers-reduced-motion: reduce)'

let current: UiSettings = DEFAULT_PREFS
const listeners = new Set<() => void>()

function matches(query: string): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(query).matches
}

/** Decorative animations off: the setting or the system's prefers-reduced-motion. */
export function reducedMotion(): boolean {
  return current.reduced_motion || matches(REDUCED_QUERY)
}

function apply(): void {
  const root = document.documentElement
  const light =
    current.color_mode === 'light' || (current.color_mode === 'system' && matches(LIGHT_QUERY))
  root.dataset.mode = light ? 'light' : 'dark'
  root.dataset.board = current.board
  root.dataset.motion = reducedMotion() ? 'reduced' : 'full'
}

function valid(value: unknown): value is UiSettings {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    ['system', 'light', 'dark'].includes(String(v.color_mode)) &&
    BOARDS.includes(v.board as BoardTheme) &&
    PIECE_SETS.includes(v.pieces as PieceSet) &&
    typeof v.sound === 'boolean' &&
    typeof v.volume === 'number' &&
    typeof v.reduced_motion === 'boolean'
  )
}

function readCache(): UiSettings | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null')
    return valid(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** Applies preferences now (all boards re-render) and caches them for the next load. */
export function setPrefs(next: UiSettings): void {
  current = next
  apply()
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(next))
  } catch {
    // Storage blocked: the backend still has them.
  }
  for (const listener of listeners) listener()
}

/** Applies the cached preferences, then the backend's; follows the system colour scheme. */
export function initPrefs(): void {
  current = readCache() ?? DEFAULT_PREFS
  apply()
  if (typeof window.matchMedia === 'function') {
    for (const query of [LIGHT_QUERY, REDUCED_QUERY]) {
      window.matchMedia(query).addEventListener('change', apply)
    }
  }
  uiApi
    .get()
    .then(setPrefs)
    .catch(() => {
      // Backend unreachable: keep the cached ones.
    })
}

export function prefs(): UiSettings {
  return current
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The current preferences; the component re-renders when they change. */
export function usePrefs(): UiSettings {
  return useSyncExternalStore(subscribe, prefs)
}

/**
 * The value of a colour token, for the few places that need a literal colour instead of
 * `var(--…)` (SVG presentation attributes drawn by react-chessboard, such as arrows).
 */
export function token(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

/** `var(--name)` → its literal value (other colours unchanged). */
export function resolveColor(color: string): string {
  const match = /^var\((--[\w-]+)\)$/.exec(color)
  return match?.[1] ? token(match[1], '#888888') : color
}

let saveTimer: number | null = null
let waiting: { resolve: () => void; reject: (error: unknown) => void }[] = []

/**
 * Changes preferences: applied at once, saved in the backend after `delayMs` (a slider saves
 * once it stops moving). The promise settles when that save does.
 */
export function updatePrefs(change: Partial<UiSettings>, delayMs = 0): Promise<void> {
  setPrefs({ ...current, ...change })
  return new Promise((resolve, reject) => {
    waiting.push({ resolve, reject })
    if (saveTimer !== null) window.clearTimeout(saveTimer)
    saveTimer = window.setTimeout(() => {
      saveTimer = null
      const settle = waiting
      waiting = []
      uiApi
        .save(current)
        .then(() => {
          for (const w of settle) w.resolve()
        })
        .catch((error: unknown) => {
          for (const w of settle) w.reject(error)
        })
    }, delayMs)
  })
}
