import { useEffect, useRef } from 'react'
import { Chess } from 'chess.js'
import type { GameState } from '../../api/games'
import { emit, moveEvent } from '../../feedback/events'
import { playerOutcome } from './gameText'

/** Pause between the last move's sound and the end-of-game one (ms). */
const END_DELAY_MS = 380

/**
 * Feedback for the game shown on /play (phase 6.5): the bot's moves when they appear and the end
 * of the game. The player's own moves sound when they are made (usePlayGame.move), so only the
 * bot's new moves are emitted here. Loading a game (no previous state) is silent.
 */
export function usePlayFeedback(game: GameState | null): void {
  const previous = useRef<GameState | null>(null)
  useEffect(() => {
    const before = previous.current
    previous.current = game
    if (!before || !game || before.id !== game.id) return
    if (game.moves.length > before.moves.length) {
      const board = new Chess(before.fen)
      for (const move of game.moves.slice(before.moves.length)) {
        const fen = board.fen()
        try {
          board.move({
            from: move.uci.slice(0, 2),
            to: move.uci.slice(2, 4),
            promotion: move.uci[4],
          })
        } catch {
          break
        }
        if (move.by_bot) emit(moveEvent(fen, move.uci) ?? 'move')
      }
    }
    if (
      before.status === 'ongoing' &&
      game.status === 'finished' &&
      game.result &&
      game.result !== '*'
    ) {
      const outcome = playerOutcome(game.result, game.player_color)
      // Not cancelled by later updates: the game is over, its sound should still play.
      window.setTimeout(() => {
        emit(outcome)
      }, END_DELAY_MS)
    }
  }, [game])
}
