import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PREFS, reducedMotion, setPrefs, updatePrefs } from './prefs'
import { mockApi } from '../test/fetchMock'

afterEach(() => {
  setPrefs(DEFAULT_PREFS)
  vi.unstubAllGlobals()
})

describe('preferences on <html>', () => {
  it('sets mode, board and motion', () => {
    setPrefs({ ...DEFAULT_PREFS, color_mode: 'dark', board: 'slate', reduced_motion: true })
    const root = document.documentElement
    expect(root.dataset.mode).toBe('dark')
    expect(root.dataset.board).toBe('slate')
    expect(root.dataset.motion).toBe('reduced')
    expect(reducedMotion()).toBe(true)
    setPrefs({ ...DEFAULT_PREFS, color_mode: 'light', reduced_motion: false })
    expect(root.dataset.mode).toBe('light')
    expect(root.dataset.motion).toBe('full')
  })

  it("the system's prefers-reduced-motion also reduces the animations", () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduced-motion'),
      addEventListener: () => undefined,
    }))
    setPrefs({ ...DEFAULT_PREFS, reduced_motion: false })
    expect(document.documentElement.dataset.motion).toBe('reduced')
  })

  it('updatePrefs applies at once and saves once after the pause', async () => {
    vi.useFakeTimers()
    const calls = mockApi([{ method: 'PUT', path: '/api/settings/ui', body: {} }])
    const first = updatePrefs({ volume: 40 }, 400)
    const second = updatePrefs({ volume: 45 }, 400)
    expect(document.documentElement.dataset.board).toBe('brown')
    vi.advanceTimersByTime(400)
    vi.useRealTimers()
    await Promise.all([first, second])
    const puts = calls.filter((c) => c.method === 'PUT')
    expect(puts).toHaveLength(1)
    expect(puts[0]?.body).toMatchObject({ volume: 45 })
  })
})
