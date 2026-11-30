import { request } from './client'

export type ColorMode = 'system' | 'light' | 'dark'
export type BoardTheme = 'brown' | 'blue' | 'gray' | 'wood' | 'slate'
export type PieceSet = 'cburnett' | 'mpchess' | 'chessnut' | 'rhosgfx'

/** Interface settings (phase 6.5), stored in the backend database. */
export interface UiSettings {
  color_mode: ColorMode
  board: BoardTheme
  pieces: PieceSet
  sound: boolean
  /** 0-100. */
  volume: number
  /** "Animaciones reducidas" (the system's prefers-reduced-motion also counts). */
  reduced_motion: boolean
}

export const uiApi = {
  get: () => request<UiSettings>('/settings/ui'),
  save: (s: UiSettings) =>
    request<UiSettings>('/settings/ui', { method: 'PUT', body: JSON.stringify(s) }),
}
