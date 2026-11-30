import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { mockApi } from '../test/fetchMock'
import { DEFAULT_PREFS, prefs, setPrefs } from '../theme/prefs'
import { SoundToggle } from './SoundToggle'

afterEach(() => {
  setPrefs(DEFAULT_PREFS)
})

describe('SoundToggle (header)', () => {
  it('mutes and unmutes, saving the setting', async () => {
    const calls = mockApi([{ method: 'PUT', path: '/api/settings/ui', body: {} }])
    setPrefs({ ...DEFAULT_PREFS, sound: true })
    render(<SoundToggle />)
    fireEvent.click(screen.getByRole('button', { name: 'Silenciar sonidos' }))
    expect(prefs().sound).toBe(false)
    expect(await screen.findByRole('button', { name: 'Activar sonidos' })).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 10))
    expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ sound: false })
  })
})
