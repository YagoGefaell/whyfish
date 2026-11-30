import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { Flag, Handshake, Trophy, X } from 'lucide-react'
import { gamesApi, type Color, type GameResult, type GameState } from '../../api/games'
import { Board } from '../../components/board/Board'
import { COLOR_LABEL, endText, playerOutcome, terminationText } from './gameText'
import { AnalyzeButton } from './AnalyzeButton'
import { MoveList } from './MoveList'
import { usePlayFeedback } from './usePlayFeedback'
import { usePlayGame, type PlayGame } from './usePlayGame'

const BUTTON = 'btn'

export function PlayPage() {
  const { id } = useParams()
  const gameId = Number(id)
  if (!Number.isInteger(gameId) || gameId <= 0) {
    return <p className="text-danger">Partida no válida.</p>
  }
  return <PlayGameView key={gameId} gameId={gameId} />
}

/** `createdAt` from the new-game page: only right after creating the game, never on a reload. */
function useCreatedAt(): number | null {
  const location = useLocation()
  const navigate = useNavigate()
  const [createdAt] = useState(() => {
    const state: unknown = location.state
    if (state && typeof state === 'object' && 'createdAt' in state) {
      const value = state.createdAt
      return typeof value === 'number' ? value : null
    }
    return null
  })
  useEffect(() => {
    // Drop it from the history entry: a reload must not wait again.
    if (location.state) void navigate(location.pathname, { replace: true, state: null })
  }, [location.state, location.pathname, navigate])
  return createdAt
}

function PlayGameView({ gameId }: { gameId: number }) {
  const play = usePlayGame(gameId, useCreatedAt())
  usePlayFeedback(play.game)
  const [orientation, setOrientation] = useState<Color | null>(null)
  // The end-of-game card can be closed to look at the final position.
  const [cardClosed, setCardClosed] = useState(false)

  if (play.loadError) return <p className="text-danger">{play.loadError}</p>
  if (!play.game || !play.fen) return <p className="text-muted">Cargando partida…</p>

  const game = play.game
  if (game.source === 'imported') {
    return (
      <p>
        Esta partida es importada.{' '}
        <Link className="text-accent-strong underline" to={`/review/${String(game.id)}`}>
          Ver su revisión
        </Link>
      </p>
    )
  }
  const finished = game.status === 'finished'
  const playerTurn = !finished && game.turn === game.player_color
  const last = game.moves.at(-1)

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:justify-center">
      <div className="flex w-full min-w-0 flex-col gap-1.5 lg:w-[min(calc(100vw-27rem),calc(100dvh-8.5rem))] lg:shrink-0">
        <BotStrip label={game.bot_level_label} thinking={play.thinking} />
        <div className="relative">
          <Board
            fen={play.fen}
            orientation={orientation ?? game.player_color}
            playerColor={game.player_color}
            interactive={playerTurn && play.busy === null}
            lastMove={last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : null}
            hintSquare={play.hintSquare}
            onMove={play.move}
          />
          {finished && game.result && game.result !== '*' && !cardClosed && (
            <GameOverCard
              game={game}
              result={game.result}
              onClose={() => {
                setCardClosed(true)
              }}
            />
          )}
        </div>
      </div>
      <aside className="panel flex min-w-0 flex-col gap-4 self-start p-4 lg:w-[360px] lg:shrink-0">
        <header>
          <h2 className="text-lg font-semibold">
            Tú ({COLOR_LABEL[game.player_color]}) vs Stockfish · {game.bot_level_label}
          </h2>
          <StatusLine game={game} busy={play.busy} />
          {play.notice && <p className="text-sm text-warn">{play.notice}</p>}
          {play.actionError && (
            <p role="alert" className="text-sm text-danger">
              {play.actionError}
            </p>
          )}
        </header>
        <MoveList moves={game.moves} initialFen={game.initial_fen} />
        <Controls
          play={play}
          game={game}
          onFlip={() => {
            setOrientation((o) => {
              const current = o ?? game.player_color
              return current === 'white' ? 'black' : 'white'
            })
          }}
        />
        <AssistsUsed game={game} />
      </aside>
    </div>
  )
}

const OUTCOME_ICON = { win: Trophy, loss: Flag, draw: Handshake }

/** Over the board when the game ends: the result, how it ended, and what to do next. */
function GameOverCard({
  game,
  result,
  onClose,
}: {
  game: GameState
  result: GameResult
  onClose: () => void
}) {
  const outcome = playerOutcome(result, game.player_color)
  const Icon = OUTCOME_ICON[outcome]
  return (
    <div className="absolute inset-0 z-20 grid place-items-center bg-overlay p-4">
      <section
        role="dialog"
        aria-label="Fin de la partida"
        className="panel fx-pop relative flex w-full max-w-xs flex-col items-center gap-3 p-5 text-center shadow-lg"
      >
        <button
          type="button"
          className="btn-icon absolute top-2 right-2 h-8 w-8 border-0 bg-transparent"
          aria-label="Ver el tablero"
          onClick={onClose}
        >
          <X size={16} />
        </button>
        <Icon
          size={32}
          aria-hidden="true"
          className={
            outcome === 'win' ? 'text-accent' : outcome === 'loss' ? 'text-muted' : 'text-fg'
          }
        />
        <h3 className="text-xl font-semibold">{endText(result, null, game.player_color)}</h3>
        {game.termination && (
          <p className="text-sm text-muted">{terminationText(game.termination)}</p>
        )}
        <div className="flex flex-wrap justify-center gap-2">
          <AnalyzeButton game={game} />
          <Link className="btn" to="/">
            Nueva partida
          </Link>
        </div>
      </section>
    </div>
  )
}

/** The bot's strip above the board, with a discreet "pensando…" while its reply is held back. */
function BotStrip({ label, thinking }: { label: string | null; thinking: boolean }) {
  return (
    <div data-testid="bot-strip" className="flex h-6 items-center gap-2 text-sm font-semibold">
      <span>Stockfish{label ? ` · ${label}` : ''}</span>
      {thinking && (
        <span role="status" className="animate-pulse text-xs font-medium text-muted">
          pensando…
        </span>
      )}
    </div>
  )
}

function StatusLine({ game, busy }: { game: GameState; busy: PlayGame['busy'] }) {
  if (game.status === 'finished' && game.result) {
    return (
      <p className="font-medium text-accent-strong">
        {endText(game.result, game.termination, game.player_color)}
      </p>
    )
  }
  if (busy === 'move' || game.turn !== game.player_color) {
    return <p className="text-muted">Stockfish está pensando…</p>
  }
  return <p className="text-accent-strong">Te toca ({COLOR_LABEL[game.player_color]})</p>
}

function Controls({ play, game, onFlip }: { play: PlayGame; game: GameState; onFlip: () => void }) {
  const [confirmResign, setConfirmResign] = useState(false)
  const ongoing = game.status === 'ongoing'
  const idle = play.busy === null
  const playerTurn = ongoing && game.turn === game.player_color

  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={BUTTON} onClick={onFlip}>
        Girar tablero
      </button>
      {game.allow_undo && ongoing && (
        <button type="button" className={BUTTON} disabled={!idle} onClick={play.undo}>
          Deshacer
        </button>
      )}
      {game.allow_hint && ongoing && (
        <button
          type="button"
          className={BUTTON}
          disabled={!idle || !playerTurn}
          onClick={play.hint}
        >
          Pista
        </button>
      )}
      {ongoing && (
        <button type="button" className={BUTTON} disabled={!idle} onClick={play.offerDraw}>
          Ofrecer tablas
        </button>
      )}
      {ongoing &&
        (confirmResign ? (
          <span className="flex items-center gap-2 text-sm">
            ¿Abandonar?
            <button
              type="button"
              className={`${BUTTON} border-danger text-danger`}
              disabled={!idle}
              onClick={() => {
                setConfirmResign(false)
                play.resign()
              }}
            >
              Sí, abandonar
            </button>
            <button
              type="button"
              className={BUTTON}
              onClick={() => {
                setConfirmResign(false)
              }}
            >
              No
            </button>
          </span>
        ) : (
          <button
            type="button"
            className={BUTTON}
            disabled={!idle}
            onClick={() => {
              setConfirmResign(true)
            }}
          >
            Abandonar
          </button>
        ))}
      <a className={BUTTON} href={gamesApi.pgnUrl(game.id)} download>
        Descargar PGN
      </a>
      {!ongoing && <AnalyzeButton game={game} />}
      {!ongoing && (
        <Link className={BUTTON} to="/">
          Nueva partida
        </Link>
      )}
    </div>
  )
}

function AssistsUsed({ game }: { game: GameState }) {
  if (!game.allow_undo && !game.allow_hint) return null
  return (
    <p className="text-sm text-muted">
      Ayudas usadas:
      {game.allow_undo && ` deshacer ${String(game.undo_count)}`}
      {game.allow_undo && game.allow_hint && ' ·'}
      {game.allow_hint && ` pistas ${String(game.hint_count)}`}
    </p>
  )
}
