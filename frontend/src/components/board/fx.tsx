import { useCallback, useEffect, useRef, useState } from 'react'
import { captureSquare, checkedKingSquare } from './moves'

/**
 * Board effects (phase 6.5): a flash on the square of a capture and a ring out of the checked
 * king, once per new position (keyed by the FEN, so React mounts them again and the CSS
 * animation replays). `enabled` false (long jumps) shows neither. The check square keeps its
 * static highlight (CHECK_STYLE) either way; the CSS hides these with reduced motion.
 */
export function useBoardFx(fen: string, enabled: boolean) {
  const previous = useRef(fen)
  const [fx, setFx] = useState<{ fen: string; capture: string | null; check: string | null }>({
    fen,
    capture: null,
    check: null,
  })
  useEffect(() => {
    const before = previous.current
    previous.current = fen
    if (before === fen) return
    setFx({
      fen,
      capture: enabled ? captureSquare(before, fen) : null,
      check: enabled ? checkedKingSquare(fen) : null,
    })
  }, [fen, enabled])

  return function overlay(square: string) {
    if (fx.fen !== fen) return null
    return (
      <>
        {fx.capture === square && (
          <span
            key={`capture-${fen}`}
            data-fx="capture"
            className="fx-capture pointer-events-none absolute inset-0 z-[1]"
          />
        )}
        {fx.check === square && (
          <span
            key={`check-${fen}`}
            data-fx="check"
            className="fx-check pointer-events-none absolute inset-[10%] z-[1]"
          />
        )}
      </>
    )
  }
}

/** A short shake of the board (an illegal move, a wrong answer): the class and its trigger. */
export function useShake(): [string, () => void] {
  const [on, setOn] = useState(false)
  const timer = useRef<number | null>(null)
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    [],
  )
  const shake = useCallback(() => {
    setOn(false)
    // Next frame, so a shake during a shake starts again.
    window.requestAnimationFrame(() => {
      setOn(true)
      if (timer.current !== null) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        setOn(false)
      }, 360)
    })
  }, [])
  return [on ? 'fx-shake' : '', shake]
}
