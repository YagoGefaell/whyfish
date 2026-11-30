import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameState } from '../../api/games'
import { onFeedback, type FeedbackEvent } from '../../feedback/events'
import { gameState } from '../../test/factories'
import { usePlayFeedback } from './usePlayFeedback'

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'
const AFTER_D5 = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2'
const AFTER_EXD5 = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2'
const AFTER_QXD5 = 'rnb1kbnr/ppp1pppp/8/3q4/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3'

let events: FeedbackEvent[]
let stop: () => void
beforeEach(() => {
  events = []
  stop = onFeedback((e) => events.push(e))
})
afterEach(() => {
  stop()
  vi.useRealTimers()
})

let ply = 0
const move = (uci: string, san: string, by_bot: boolean) => ({ ply: ply++, uci, san, by_bot })

describe('usePlayFeedback', () => {
  it('loading a game is silent; a bot move sounds (its own kind)', () => {
    const loaded = gameState({
      fen: AFTER_D5,
      moves: [move('e2e4', 'e4', false), move('d7d5', 'd5', true)],
    })
    const { rerender } = renderHook(
      (g: GameState) => {
        usePlayFeedback(g)
      },
      { initialProps: loaded },
    )
    expect(events).toEqual([])
    // The player's exd5 (already sounded when made) and the bot's Qxd5 arrive together.
    rerender({
      ...loaded,
      fen: AFTER_QXD5,
      moves: [...loaded.moves, move('e4d5', 'exd5', false), move('d8d5', 'Qxd5', true)],
    })
    expect(events).toEqual(['capture'])
  })

  it('the end of the game sounds after the last move', () => {
    vi.useFakeTimers()
    const before = gameState({
      fen: AFTER_E4,
      player_color: 'black',
      moves: [move('e2e4', 'e4', true)],
    })
    const { rerender } = renderHook(
      (g: GameState) => {
        usePlayFeedback(g)
      },
      { initialProps: before },
    )
    rerender({ ...before, status: 'finished', result: '1-0', termination: 'resignation' })
    expect(events).toEqual([])
    vi.advanceTimersByTime(400)
    expect(events).toEqual(['loss'])
  })

  it('a draw and a win', () => {
    vi.useFakeTimers()
    const before = gameState({ fen: AFTER_EXD5 })
    const { rerender } = renderHook(
      (g: GameState) => {
        usePlayFeedback(g)
      },
      { initialProps: before },
    )
    rerender({ ...before, status: 'finished', result: '1/2-1/2', termination: 'draw_agreed' })
    vi.advanceTimersByTime(400)
    const other = gameState({ id: 8, fen: AFTER_EXD5 })
    rerender(other)
    rerender({ ...other, status: 'finished', result: '1-0', termination: 'checkmate' })
    vi.advanceTimersByTime(400)
    expect(events).toEqual(['draw', 'win'])
  })
})
