import { Chess } from 'chess.js'

/**
 * Feedback events (phase 6.5): what happened on the board or in a lesson. Pages emit them;
 * sound (sound.ts) and visual effects listen. Nothing here plays or draws anything.
 */
export type FeedbackEvent =
  | 'move'
  | 'capture'
  | 'check'
  | 'castle'
  | 'promote'
  | 'illegal'
  | 'win'
  | 'loss'
  | 'draw'
  | 'correct'
  | 'wrong'
  | 'session-complete'
  | 'consequence'

type Listener = (event: FeedbackEvent) => void

const listeners = new Set<Listener>()

export function emit(event: FeedbackEvent): void {
  for (const listener of listeners) listener(event)
}

/** Listens to every event; returns the unsubscribe function. */
export function onFeedback(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * The event of a move (one sound per move): check first (the most important), then promotion,
 * castling, capture, plain move. Null if the move is not legal in `fen`.
 */
export function moveEvent(fen: string, uci: string): FeedbackEvent | null {
  try {
    const board = new Chess(fen)
    const move = board.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    })
    if (move.san.endsWith('+') || move.san.endsWith('#')) return 'check'
    if (move.isPromotion()) return 'promote'
    if (move.isKingsideCastle() || move.isQueensideCastle()) return 'castle'
    if (move.isCapture() || move.isEnPassant()) return 'capture'
    return 'move'
  } catch {
    return null
  }
}

const placement = (fen: string) => fen.split(' ')[0]

/**
 * The event of a step on a board that shows positions (review, replays): the move from→to of
 * `before` if it leads to `after` (any promotion), else a plain "move" (a step back or a jump).
 */
export function stepEvent(before: string, after: string, from: string, to: string): FeedbackEvent {
  for (const promotion of ['', 'q', 'r', 'b', 'n']) {
    const uci = from + to + promotion
    const event = moveEvent(before, uci)
    if (event === null) continue
    const board = new Chess(before)
    board.move({ from, to, promotion: promotion || undefined })
    if (placement(board.fen()) === placement(after)) return event
  }
  return 'move'
}
