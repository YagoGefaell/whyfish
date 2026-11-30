import { describe, expect, it, vi } from 'vitest'
import { emit, moveEvent, onFeedback, stepEvent } from './events'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

describe('moveEvent: one sound per move', () => {
  it.each([
    ['plain move', START, 'e2e4', 'move'],
    ['capture', 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2', 'e4d5', 'capture'],
    [
      'en passant',
      'rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3',
      'e5f6',
      'capture',
    ],
    ['castling', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1', 'castle'],
    ['promotion with check', 'k7/4P3/8/8/8/8/8/4K3 w - - 0 1', 'e7e8q', 'check'],
    ['promotion', '8/4P3/8/8/8/8/k7/4K3 w - - 0 1', 'e7e8n', 'promote'],
    // Check wins over capture: 3.Bxf7+.
    [
      'capture with check',
      'rnbqk1nr/pppp1ppp/8/2b1p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3',
      'c4f7',
      'check',
    ],
  ])('%s', (_, fen, uci, event) => {
    expect(moveEvent(fen, uci)).toBe(event)
  })

  it('an illegal move has no event', () => {
    expect(moveEvent(START, 'e2e5')).toBeNull()
  })
})

describe('stepEvent: steps on a board that shows positions', () => {
  const after = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'
  it('a step forward is the move', () => {
    expect(stepEvent(START, after, 'e2', 'e4')).toBe('move')
    const takes = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2'
    const took = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2'
    expect(stepEvent(takes, took, 'e4', 'd5')).toBe('capture')
  })
  it('a step back (the move does not lead there) is a plain move', () => {
    const takes = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2'
    const took = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2'
    expect(stepEvent(took, takes, 'e4', 'd5')).toBe('move')
  })
})

describe('feedback bus', () => {
  it('delivers events until unsubscribed', () => {
    const listener = vi.fn()
    const stop = onFeedback(listener)
    emit('check')
    stop()
    emit('move')
    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith('check')
  })
})
