# Progreso

_Claude Code mantiene este archivo al final de cada sesión._

## Fase actual
Fase 6 (aprendizaje a largo plazo: 6a importación, 6b estadísticas, 6c entrenamiento) —
**cerrada** (2026-11-27). **Fase 6.5 (identidad propia y feedback) terminada** (2026-11-30),
pendiente de la revisión del usuario: interfaz limpia (claro/oscuro), tablero y piezas en
Ajustes, sonido con Web Audio y feedback visual. Fase 7 (Raspberry Pi), sin empezar.
Cambio de rumbo (2026-11-26): sin LLM; explicaciones siempre por plantilla. Fases renumeradas:
5 "Ver por qué", 6 aprendizaje a largo plazo, 7 Raspberry Pi; LLM y chat en "Ideas futuras".

## Hecho
- Reorganización del repo: `CLAUDE.md` en raíz, docs en `docs/`, README y .gitignore.
- SPEC/ROADMAP/CLAUDE actualizados con las decisiones de abajo.
- Stockfish 19 (build oficial `linux-x86-64-universal`, selecciona AVX512-ICL en esta CPU)
  instalado en `~/.local/bin/stockfish`.
- **Backend** (`backend/`, uv, Python 3.12): FastAPI con `create_app()` y motor inyectable;
  `app/config.py` (pydantic-settings, lee `.env` de la raíz); `app/engine/stockfish.py`
  (`Engine` Protocol + `StockfishEngine`: arranque con timeout, `Threads`/`Hash`, ping,
  cierre limpio incluso si el proceso ya murió); `GET /api/health` → 200 con nombre/versión o
  503 con el motivo. ruff + `mypy --strict` limpios.
- **Tests backend:** 5 unitarios con `FakeEngine` + 4 de integración con Stockfish real
  (marcador `stockfish`, se saltan si falta el binario).
- **Frontend** (`frontend/`, pnpm): Vite + React 19 + TS `strict`, Tailwind v4, ESLint
  (typescript-eslint strictTypeChecked) + Prettier, Vitest + Testing Library. Página mínima
  que muestra el estado del motor vía `/api/health` (proxy Vite sin reescritura).
- `Makefile`: `install`, `dev`, `test`, `lint`, `fmt`, `help`. `.env.example`.
- Aceptación verificada: `make dev` levanta ambos; `/api/health` (directo y vía Vite) devuelve
  `Stockfish 19`; `make test` y `make lint` pasan; Ctrl-C cierra motor y servidores sin errores.
- **Fix post-cierre:** pings concurrentes a `/api/health` (StrictMode de React duplica el fetch en dev)
  se cancelaban entre sí en python-chess → 500/503. Ahora `StockfishEngine` serializa todos los
  comandos UCI con un `asyncio.Lock`. Test de regresión con 5 pings concurrentes.
- Proyecto renombrado a **whyfish** (README, CLAUDE.md, SPEC, títulos, nombres de paquete).

### Fase 1 — Jugar contra el bot
- **Backend:**
  - `app/play/rules.py` (lógica pura: validar jugadas, fin de partida, deshacer, niveles→opciones
    UCI, aceptación de tablas, PGN); `app/play/service.py` (`GameRepository` para BD sin motor +
    `GameService` para comandos con motor inyectado); `app/models/game.py` (`Game`, `Move`);
    `app/db.py`; `app/api/games.py` + `schemas.py`.
  - Endpoints bajo `/api`: `GET /levels`, `GET|POST /games`, `GET /games/{id}`,
    `POST /games/{id}/moves|undo|hint|resign|draw`, `GET /games/{id}/pgn`.
  - Las lecturas (partida, historial, PGN) funcionan sin motor; los comandos dan 503 si no hay.
    Si el motor falla a mitad de jugada no se guarda nada.
  - Mutaciones de partida serializadas con un lock global (app de un solo usuario).
  - `/api/health` con el motor ocupado no hace ping: responde `ok` + `busy: true` si el proceso
    vive (resuelve la deuda de la Fase 0).
- **Frontend:** react-router (`/`, `/play/:id`, `/games`); tablero react-chessboard con
  arrastrar y soltar, diálogo de promoción propio, última jugada resaltada, rey en jaque, casilla
  de pista, girar tablero; lista de jugadas; controles (deshacer, pista, tablas, abandonar con
  confirmación, descargar PGN); historial. Movimiento optimista con chess.js y resincronización
  con la FEN del servidor.
- **Tests:** backend 67 unitarios (`make test`, ~2 s) + 9 de integración con Stockfish real
  (`make test-integration`, ~10 s; partida completa contra los 5 niveles + PGN válido; todas
  terminan en mate). Frontend 24 (Vitest). Recarga a mitad de partida cubierta en ambos:
  backend (app nueva sobre la misma BD → estado idéntico, incluso sin motor) y frontend
  (`/play/:id` reconstruye posición, turno, jugadas y ayudas usadas desde el servidor).
- Verificado a mano por API vía Vite con Stockfish real: crear, jugar, health durante búsqueda,
  pista, deshacer, tablas, PGN.
- **Ajustes de cierre (aprobados tras la revisión):**
  - Tablas: el bot no las acepta hasta que se hayan jugado `DRAW_MIN_MOVES` (20) jugadas
    completas en la propia partida, sin consultar al motor; la respuesta indica el motivo
    (`declined_reason`: `too_early` | `position`).
  - Nueva partida desde FEN (campo opcional en el formulario). El backend valida formato,
    legalidad (`board.is_valid()`) y que no esté terminada; mensajes en español. Si en la FEN
    mueve el bot, juega primero. PGN con `[SetUp "1"]` y `[FEN "..."]`. La lista de jugadas
    numera según la FEN (turno y número de jugada).
  - Tests: backend 94 unitarios + 9 integración; frontend 27.

### Fase 2 — Motor de análisis y clasificación
- **Lógica pura** (`app/analysis/`): `winprob.py` (win% y precisión Lichess, fórmulas
  documentadas), `material.py` (material, SEE con piezas clavadas/rayos X, piezas recién en
  prise), `book.py` (libro lichess-org/chess-openings, CC0, copiado en `app/analysis/data/`),
  `classify.py` (SPEC §3 en el orden acordado), `review.py` (revisión, resumen por jugador,
  momentos clave con perspectiva), `positions.py` (posiciones con historia reversible y clave
  de caché).
- **Motor y trabajo:** `engine/pool.py` (motores de análisis aparte del de juego, se arrancan
  por análisis y se cierran al terminar), `analysis/runner.py` (`AnalysisService`: un análisis a
  la vez, caché `PositionAnalysis`, progreso, análisis interrumpidos → fallidos al arrancar).
- **API:** `POST|GET /api/games/{id}/analysis`, `GET .../analysis/stream` (SSE nativo de
  FastAPI: `progress`, `done`, `failed`), `GET .../review`. La revisión se recalcula en cada
  petición desde la caché (ajustar umbrales no exige reanalizar).
- **CLI:** `make analyze PGN=…` imprime la tabla de jugadas clasificadas y el tiempo.
- **Tests:** 172 rápidos (`make test`); integración con Stockfish real (~50 s): 14 fixtures
  reales revisados por el usuario, a profundidad 16 + aceptación (Byrne–Fischer, 82 medias
  jugadas, **11,2 s** con ajustes por defecto vía API). `pytest tests/analysis` pasa entero.
- **Cierre (decisiones del usuario tras revisar los fixtures):** Teoría solo con Δ < 10;
  sacrificio también con una pieza que ya estaba en prise si podía salvarse y no se hizo;
  brillante con win% posterior ≥ 45; el mate en una nunca es "!". Profundidad de los fixtures
  bajada a 16 (los 14 dan lo mismo que a 20, 4× más rápido).
- Bugs encontrados y corregidos durante la fase: `POST /analysis` síncrono no podía crear la
  tarea (sin event loop); el 404 del SSE se lanzaba dentro del generador (demasiado tarde).

### Fase 3 — Interfaz de revisión
- **Migraciones con Alembic** (`backend/migrations/`): 0001 = esquema de las fases 1–2,
  0002 = partidas importadas. `init_db` marca con 0001 una base sin `alembic_version` y migra.
  Copia de seguridad previa en `data/backups/whyfish-2026-11-25-pre-alembic.db`; migración
  probada sobre una copia (partida 1 intacta). La base real se migra al próximo arranque.
- **Importar PGN:** `POST /api/games/import`, detección del color por `PLAYER_NAME`, 422
  `color_required` con los nombres; partidas importadas analizables siempre y no jugables.
- **Evaluación bajo demanda:** `POST /api/analysis/evaluate {fen, moves?, multipv?}` con el
  pool de análisis, ahora compartido y persistente (`PoolManager`: se arranca al usarse y se
  cierra tras `ANALYSIS_POOL_IDLE_S` sin uso). Respuesta solo con hechos (UCI, SAN, cp/mate,
  win%), pensada como herramienta del coach (Fase 6).
- **Frontend:** `/review/:id` (tablero con flechas e icono de clasificación en la casilla de
  destino, barra de evaluación vertical/horizontal, gráfica SVG clicable, lista, detalle con
  línea mejor y refutación clicables, hueco `MoveExplanation` con texto provisional, resumen y
  momentos clave), exploración de variantes con evaluación (debounce 250 ms + abort), teclado
  (← → Inicio Fin Esc), progreso del análisis por SSE, `/import`, botones "Analizar partida"
  al terminar y en el Historial, diseño móvil con pestañas.
- **Tests:** backend 203 rápidos + 24 integración; frontend 40 (Vitest); **e2e Playwright**
  (`make test-e2e`, escritorio + Pixel 7) con capturas en `frontend/e2e-artifacts/`.
- Bugs encontrados con el e2e: Playwright recarga el config en cada worker y borraba la base
  de prueba en uso (ahora la ruta se fija una vez y se pasa por entorno).

### Fase 3.5 — Rediseño de la revisión
- **Tema:** oscuro sobrio (tokens en `src/index.css`), Inter servida localmente, foco visible,
  contraste del texto secundario ≥ 5,4:1. Botones `.btn`, `.btn-primary`, `.btn-icon`, `.panel`.
- **Iconos:** `ClassBadge` (insignias SVG propias, color fijo por categoría), `lucide-react` para
  la interfaz; sin emojis en toda la app.
- **Piezas:** set cburnett de Wikimedia Commons (Colin M.L. Burnett), usado bajo **BSD** de su
  licencia triple; aviso en `frontend/src/assets/pieces/cburnett/LICENSE.md`. Ajustadas antes
  de la Fase 4 (ver abajo).
- **Revisión:** Resumen primero (posición final en el tablero, precisión, tabla de categorías
  con la columna del usuario destacada, momentos clave, "Empezar revisión"); panel con la
  gráfica arriba, pestañas, coach (insignia + "4… Bxf3 es una imprecisión", explicación
  provisional, "La mejor era X" + flecha verde automáticas si la jugada no fue la mejor,
  "Ver línea" numerada y clicable, "Detalles del motor" plegado que recuerda su estado), lista
  en dos columnas con insignias solo en !!, !, ?!, ?, ?? y ✗, navegación con "Siguiente error"
  (N) y ayuda de atajos. Tablero con franjas de jugador (usuario abajo, precisión a la
  derecha), resaltado de origen/destino en el color de la clasificación e insignia en la
  esquina, animación solo en pasos sueltos. Mientras se analiza, el tablero ya muestra la
  partida y el panel la barra de progreso.
- **Maquetación:** el tablero ocupa todo el alto disponible (616 px en 1366×768); tablero +
  panel centrados; en móvil, tablero a todo el ancho y panel debajo.
- **Cabecera de la app:** sin "Motor listo"; aviso discreto solo si el motor no responde.
- **Tests:** frontend 45 (Vitest); e2e en 1920×1080, 1366×768 y Pixel 7 con capturas y
  comprobaciones de tamaño y centrado.

### Ajuste del tablero (antes de la Fase 4)
- **Piezas al 100 % de la casilla**, sin escalado (el SVG trae su margen, como Lichess /
  chessground: pieza de 12,5 % con `background-size: cover`). Un solo componente `PieceImage`
  para la casilla, la pieza arrastrada y el diálogo de coronación.
- **Causa del descentrado:** react-chessboard mete la pieza en un div sin tamaño dentro de una
  casilla flex; el 100 % se resolvía contra el contenido y la pieza quedaba pegada arriba. Ahora
  el contenido de la casilla (`SQUARE_CONTENT`, en ambos `squareRenderer`) va fijado a sus bordes
  como grid estirado. Las coordenadas llevan `z-index` para seguir por encima de las piezas.
- **Arrastre:** sin el `scale(1.2)` por defecto de la librería; mismo tamaño que en reposo y el
  cursor en el centro (`snapCenterToCursor`). Fantasma en origen con opacidad 0,3, como Lichess.
- Los SVG llevan ahora `viewBox="0 0 45 45"` (anotado en su LICENSE.md).
- **e2e `board.spec.ts`** (solo en el proyecto desktop-1920, contextos con DPR 1 y 2): la pieza
  coincide con la casilla al píxel, la arrastrada mide lo mismo y queda centrada en el cursor,
  y el diálogo de coronación muestra la pieza centrada llenando el botón. Recortes 4×4 en
  `frontend/e2e-artifacts/board-*.png`. Lichess bloquea navegadores headless (Cloudflare), así
  que la comparación se hizo contra el CSS de chessground.

### Fase 4 — Hechos y explicaciones por plantilla (cerrada 2026-11-26)
- **Hechos** (`analysis/facts.py` + `analysis/detectors/`): piezas colgadas (SEE), amenazas
  creadas y neutralizadas, mate en 1 como amenaza, doble ataque, clavada, ataque a la
  descubierta, jaque doble, resultado de cada línea (material cerrado con SEE, mate, capturas,
  coronación), estructura de peones, escudo del rey, desarrollo, fase. Con casillas. Sin motor:
  salen de las líneas MultiPV guardadas.
- **Explicaciones** (`explain/`): idea principal por prioridad (SPEC §5.1, con la regla de la
  gran jugada), plantillas de nivel 1 y 2 en español con `[[SAN]]`, referencia por marca
  (posición base + jugadas UCI), validación de marcas lista para la Fase 5, anotaciones (nivel 1
  ≤ 3, nivel 2 ≤ 6). ~8 ms por explicación: sin caché hasta la Fase 5.
- **API:** `GET /api/games/{id}/moves/{ply}/explanation?level=1|2`.
- **Frontend:** texto con jugadas clicables (se muestran en el tablero como variante, o se salta
  a la jugada si es de la partida), "Profundizar", flechas roja/ámbar y casillas marcadas.
- **Informe:** muestra fija de 20 (regla en `explain/report.py`), regenerado el 2026-11-26 tras
  corregir los sacrificios: 20 de 20 de las 6 partidas del usuario,
  con diagrama, textos y hechos usados marcados. Las partidas del usuario se leyeron de
  `data/whyfish.db` en solo lectura (SHA-1 comprobado antes y después) y se analizaron en una base
  temporal.
- **Punto de consecuencia** (`analysis/consequence.py`, SPEC §5.3): el material de cada línea es
  el del ply donde se materializa (resuelto por quiescencia, nunca a mitad de un intercambio;
  mate y coronación incluidos), con piezas perdidas/ganadas netas. Lo usan las ideas de error
  («pierde la dama a cambio de un caballo»), las ganancias y será la base de "Ver por qué".
  En ? y ?? la idea es la mayor consecuencia de la refutación (pieza colgada solo si es lo que
  se pierde); con poco material perdido se añade lo que dice la evaluación. ~25 ms por
  explicación (antes ~8): la quiescencia en cada ply.
- **Clasificación (2026-11-26):** sacrificio = captura legal con SEE favorable + material
  resuelto + alternativa + verificación con el motor (cota del MultiPV si la captura no está
  listada); sin !! si ya ibas por debajo en material; sin ! si win% previo ≥ 85 o si se captura
  una pieza dejada en prise. Morphy 16.Qb8+ pasa de ! a ★ (win% 100). Recuento: tus partidas
  !! 0 / ! 5 (antes 9); fixtures !! 6 / ! 28.
- **Tests:** backend 316 + 16 fixtures reales con Stockfish, frontend 45, e2e con captura
  `*-review-explanation.png`.

### Fase 5 — "Ver por qué" (cerrada 2026-11-26)
- **Backend:** `explain/why.py` (pura: línea según la clasificación, criterio de extensión,
  final de la secuencia, frases por paso, resumen), `runner.extend_line` (extensión con el motor
  cacheada en `PositionAnalysis` con clave propia), `api/why.py`: `GET …/why?kind=` y
  `POST …/try`. Punto de consecuencia más temprano (los cambios menores posteriores no alargan
  la historia; SPEC §5.3), también para el texto de nivel 1.
- **Frontend:** botones "Ver por qué" / "Ver la idea" / "Pruébalo tú" en el panel; reproducción
  con `useWhyPlayer` (paso a paso, pausa, ◀ ▶, espacio, Esc), `WhyBar` (controles + frase/tarjeta
  bajo el tablero en móvil), `WhyPanel` (título, frase, secuencia con la defensa del motor en
  cursiva y discontinua, consecuencia en rojo/verde, tarjeta final), `TryIt`.
- **Medido:** extensión ~0,2 s por búsqueda (1–2 por secuencia, cacheadas); el informe de 10
  secuencias se genera en ~40 s con la extensión de todas las jugadas.
- **Informe:** `docs/reports/why-fase5.html` (`DATABASE_URL=… make why-report`): 10 secuencias
  de tus partidas (6 errores con material, 1 mate, 1 sin consecuencia, 1 "!", 1 ★), elegidas
  con regla fija; tus partidas se leyeron de `data/whyfish.db` en solo lectura y se analizaron
  en una base temporal.
- **Tests:** backend 330 + 16 fixtures reales, frontend 50, e2e 12 (capturas `*-why-step.png`,
  `*-why-result.png`, `*-why-try.png` en escritorio y móvil).
- **Cambio sobre el plan:** "Pruébalo tú" usa `POST /games/{id}/moves/{ply}/try` (la posición
  anterior ya está en la caché: una sola búsqueda) y "Ver la solución" es `kind=solution`, en vez
  de un endpoint genérico `POST /analysis/why`.
- **Ajustes de cierre (revisión del usuario):**
  - Resúmenes comparativos desde el lado de quien movió («Con [[g6]] seguías en la partida (el
    rival algo mejor); ahora la partida queda perdida»); nivel 2 igual («con [[X]] ganabas…»).
  - **"La mejor jugada" incoherente — diagnóstico** (286 posiciones de tus partidas): en 126 la
    2.ª línea del MultiPV estaba a Δ < 1 (empates frecuentes: p. ej. 1…d5 −20 cp frente a 1…Nf6
    −22, partida 1); en 12 posiciones decididas el win% saturado (97,5 % / 100 %) igualaba
    jugadas muy distintas (29.Qf7 +13,5 frente a 29.c5 +11,1, partida 8; 34…Ng3# frente a mate
    en 4, partida 1); y la búsqueda corta de exploración/"Pruébalo tú" (0,3 s, 1 línea) elegía
    otra mejor en 60 (44 de ellas empates guardados; p. ej. 5…Bd6 guardada frente a 5…Nf6).
  - **Corregido:** "igual de buena" a Δ < 1 (★, «También valía [[Y]]», «(o [[Y]], igual de
    buena)», acierto en "Pruébalo tú»); en posiciones decididas, desempate por centipeones /
    distancia al mate (≥ 50 cp: como mucho excelente; ≥ 150 cp: como mucho buena); exploración
    con las líneas guardadas de la posición (o de la línea guardada de la anterior); "Pruébalo
    tú" con el valor guardado o con una búsqueda searchmoves (mejor + intento) con los límites del
    análisis. En tus partidas cambian 22 de 463 clasificaciones (10 excelente → ★, 12 a la baja en
    posiciones decididas). Los 16 fixtures reales no cambian.
  - Tests finales: backend 338 + 16 fixtures reales, frontend 54, e2e 12.

### Ajuste: tiempo de "pensar" del bot (2026-11-26, fuera de fases)
- Rango por nivel en `LEVEL_PRESETS` (configurable), escala `BOT_THINK_SCALE` (0 en e2e);
  `bot_think` en `GameState`. Frontend: `usePlayGame` retiene la respuesta del bot lo que falte
  hasta el mínimo (`thinkDelay`), estado intermedio con tu jugada ya hecha, franja del bot con
  "pensando…" encima del tablero; primera jugada del bot solo con el mínimo (marca `createdAt`
  al crear la partida, que se borra del historial para que recargar no espere).
- Tests: API (rango por nivel, escala 0), Vitest con temporizadores falsos (la respuesta llega
  tras el mínimo y no antes; sin espera extra si el motor ya tardó más; apertura del bot;
  recarga sin espera).

### Fase 6a — Importación automática (cerrada 2026-11-27)
- **Backend:** `app/sync/` (clientes de Lichess y Chess.com con httpx, parseo puro, servicio
  de sincronización: primera vez 6 meses, incremental, «más antiguas», sin duplicados, color por
  usuario, errores por cuenta), `analysis/queue.py` (cola en segundo plano: más reciente
  primero, pausa persistente, un reintento), pool de motores con prioridades (interactivo >
  primer plano > cola) y motor reservado, `api/sync.py` (`/accounts`, `/sync`, `/queue`),
  `/games` con filtros y paginación. Reloj `%clk` guardado por jugada (también en PGN).
- **Migración 0003:** columnas de origen online en `game`, `move.clock_s`,
  `analysisjob.attempts`, tablas `importaccount` y `appsetting`. Se aplica sola al arrancar
  (también en la base real cuando el usuario reinicie `make dev`).
- **Frontend:** pantalla Ajustes (cuentas, estado, «Importar partidas más antiguas»),
  Historial con «Sincronizar» y progreso, estado de la cola (pausar/reanudar), filtros en la
  URL, paginación, filas compactas en móvil; la cabecera ya no se solapa en móvil.
- **Dependencia nueva:** `httpx` pasa a dependencia de ejecución (ya estaba en el lock como
  dependencia de desarrollo).
- **Tests:** backend 354 (parseo, sincronización, cola, prioridad del pool), frontend 64,
  e2e 15 (con `e2e/fake_platforms.py` como Lichess/Chess.com simulados).
- **Decisiones del usuario (2026-11-27):** cuentas en Ajustes; 6 meses y ampliar hacia atrás;
  correspondencia como ritmo; User-Agent genérico; cola más reciente primero; reloj guardado;
  en 6b filtro de origen (por defecto partidas reales) y errores con poco tiempo; en 6c sin
  bala por defecto.
- **Sin ETag en Chess.com:** la incremental solo pide los meses desde la última partida, así que
  no hacía falta; se puede añadir si hay muchas cuentas.

- **Arreglos tras la prueba (commit aparte):** libro de aperturas cargado en segundo plano al
  arrancar; «Pausar» detiene la cola tras la posición en curso y al reanudar sigue con esa
  partida desde la caché; el contador de descartes incluye los filtrados en la descarga.
- **Prueba manual (Chess.com «Jacky838», base temporal):** 56 partidas de 6 meses (0
  descartes; 50 rápidas, 5 blitz, 1 bala), color correcto en todas, reloj idéntico al PGN,
  sincronización 4,1 s, cola 10,7 s/partida (171 ms/posición), interactivo 0,1–0,4 s con la
  cola en marcha, segunda sincronización sin duplicados.
- La migración 0003 se aplicó a la base real al recargarse `make dev` durante el desarrollo
  (sin copia previa; integridad comprobada). Copias: `data/backups/whyfish-2026-11-27-*`.
  Para fases con migraciones: parar `make dev` y copiar la base antes.

### Fase 6b — Estadísticas (cerrada 2026-11-27)
- **Backend:** `app/stats/` (`insights.py`: cálculo puro por partida/jugada + servicio que lo
  mantiene al día en un proceso aparte; `aggregate.py`: estadísticas y puntos débiles, puro;
  `queries.py`; `report.py`), `GET /api/stats`. Migración 0004 (`gameinsight`,
  `moveinsight`). Umbrales en `config.py` (`StatsThresholds`).
- **Frontend:** pantalla Estadísticas (filtros en la URL, aviso de pocas partidas, puntos
  débiles con ejemplos, gráfica de precisión SVG, fases, tipos, poco tiempo, aperturas),
  `/review/:id?ply=N`, menú que se ajusta en móvil (con 5 enlaces se salía de la pantalla).
- **Cálculo en un proceso aparte:** en un hilo competía por el GIL con el servidor y ralentizaba
  los análisis (e2e de 1 min → más de 4 min); en un proceso, normal. Los tests unitarios lo
  hacen en un hilo (`INSIGHTS_PROCESS=false`).
- **Informe:** `docs/reports/stats-fase6b.html` (`make stats-report`), sobre una copia temporal
  de la base del usuario + sus 56 partidas de Chess.com (caché de análisis reutilizada).
- **Decisiones por defecto:** errores = ?, ?? y ✗; poco tiempo = reloj < mín(30 s, 10 % del
  inicial); aperturas agrupadas por familia (nombre antes de «:»); «sin causa táctica clara»
  no cuenta como punto débil; coste de una apertura = sus errores en la fase de apertura.
- **Tests:** backend 366, frontend 67, e2e 18.

### Fase 6c — Entrenamiento (cerrada 2026-11-27)
- **Backend:** `app/training/` (`logic.py` puro: Leitner, selección de la sesión con prioridad
  para los puntos débiles, racha; `service.py`: ejercicios desde los datos de la 6b con
  exclusiones guardadas, ajustes, sesiones, registro de respuestas; `report.py`),
  `api/training.py`. La corrección reutiliza la de "Pruébalo tú" (`judge_attempt`), y al acertar
  se da la explicación de nivel 1 de la mejor (`best_explanation`). Migración 0005
  (`trainingitem`, `trainingsession`). Umbrales en `config.py` (`TrainingThresholds`).
- **Frontend:** pantalla Entrenar (progreso, racha, filtro, ejercicio con contexto y quién
  mueve, ✗ con la jugada del rival resaltada, acierto con explicación y «Ver la idea», fallo
  con «Intentar otra vez» / «Ver por qué falla tu intento» / «Ver la solución», reproducciones
  con los componentes de "Ver por qué", enlace a la partida tras resolverlo), «Entrenar esto»
  en Estadísticas, sección Entrenamiento en Ajustes.
- **Decisiones (aprobadas por el usuario):** «partida decidida» = ya decidida antes de la
  última jugada del rival y todavía (con la regla literal, todas las ✗ quedarían fuera); las
  sesiones filtradas son un conjunto nuevo cada vez (la diaria, una por día); un nuevo acertado
  pasa directamente a la caja 2; **partidas reales primero** (Chess.com, Lichess, PGN) en la
  sesión diaria y en las filtradas, las de contra el bot solo completan los huecos, con la
  casilla «Incluir partidas contra el bot» en Ajustes (activada por defecto).
- **Informe:** `docs/reports/training-fase6c.html` (`make training-report`), sobre una copia
  temporal de la base del usuario + sus partidas de Chess.com: 227 posiciones, 189 ejercicios
  nuevos; fuera 20 decididas, 16 sin solución clara, 2 de bala. Con la prioridad de partidas
  reales, los 10 primeros salen de partidas de Chess.com (antes, todos de partidas contra el
  bot, las más recientes).
- **Tests:** backend 374, frontend 69, e2e 21 (6 omitidos por viewport).

### Fase 6.5 — Identidad propia y feedback (terminada)
- Copia de seguridad: `data/backups/whyfish-2026-11-27-pre-6.5.db` (API de backup de SQLite,
  solo lectura sobre la base).
- **Cambio de planteamiento (decisión del usuario):** las tres direcciones (Cuaderno, Pizarra,
  Whyfish) se descartan y se borran (tokens por tema, insignias sello/hexágono/bocadillo, logo
  de pez, `themes.ts`, Source Serif 4 y Nunito). En su lugar, una interfaz limpia única y
  tablero/piezas personalizables.
- **Tokens:** `frontend/src/theme/tokens.css`, dos ejes en `<html>`: `data-mode` (oscuro por
  defecto, bloque claro) y `data-board` (marrón por defecto; azul, gris, madera clara,
  pizarra). Grises neutros, Inter, radios pequeños, sombras mínimas. Acento índigo sobrio
  (`#8c9cf2` oscuro / `#4453c4` claro). Ningún color fuera de los tokens.
- **Clasificaciones:** relleno de insignia igual en los dos modos (símbolo oscuro), texto del
  veredicto con su token por modo (`--color-cls-*-text`). Imprecisión/error/grave error en
  amarillo/naranja/rojo, distancia OKLab comprobada. Insignia: cuadrado redondeado; iconos
  propios de Mejor (gema) y Teoría (marcapáginas).
- **Ajustes > Apariencia:** modo (sistema/claro/oscuro), tablero y piezas, con vista previa
  en vivo (3.Bxf7+?? con insignia, jaque y dos flechas). Se aplica al elegir y se guarda en la
  base: `GET/PUT /api/settings/ui` (`AppSetting` `ui_color_mode`, `ui_board`, `ui_pieces`;
  valores por defecto en `config.UI`; un valor guardado ya no válido vuelve al de por defecto).
  `src/theme/prefs.ts` aplica los atributos, cachea en localStorage (sin parpadeo al cargar) y
  re-renderiza los tableros (`usePrefs`).
- **Tableros:** cada uno con casillas, coordenadas, última jugada, resaltado neutro, pista,
  jaque, marcas (peligro/objetivo/buena) y flechas propias (en marrón y madera, ataque/objetivo
  en azul porque el ámbar no se distinguía de la casilla). El tablero de revisión ahora también
  marca el jaque.
- **Piezas:** cburnett (BSD, por defecto), mpchess (GPLv3+), chessnut (Apache 2.0), rhosgfx
  (CC0); aviso de licencia en cada carpeta.
- **Arreglo:** la «caja vacía» bajo las acciones del panel de revisión era «Detalles del
  motor» cortado por el scroll: ahora es una fila con filete y la zona de scroll tiene sombras
  de desplazamiento (`.scroll-fade`).
- **Favicon** propio (peón blanco sobre el índigo).
- **Tests:** `src/theme/contrast.test.ts` (texto e insignias ≥ 4.5:1 en ambos modos; por
  tablero: coordenadas ≥ 3:1 y ΔE OKLab mínimo de resaltados, jaque, marcas, flechas y casilla
  de la jugada clasificada); backend `tests/api/test_ui_settings.py`. Frontend 188, backend 403,
  e2e 21.
- **Capturas:** `make appearance-shots` → `frontend/e2e-artifacts/appearance/` (claro/oscuro ×
  escritorio/móvil × revisión con error, resumen, Ajustes; `boards.png`, `pieces.png`).
- **Dependencias:** ninguna nueva neta (se quitaron las dos fuentes añadidas antes).
- **Ajustes tras el OK del usuario (punto de control):**
  - Lista de jugadas de la revisión: autodesplazamiento corregido (medía `offsetTop` contra el
    panel absoluto; ahora compara rectángulos y se recalcula al redimensionar). Al menos 8 filas
    en 1366×768 (10 en la práctica): «Detalles del motor» es un botón pequeño («Motor») en la
    fila de acciones, gráfica más baja, panel y botones más compactos. El e2e de capturas
    comprueba que la jugada actual se ve y las 8 filas.
  - Plantillas: ya no añaden «Mejor era X.» / «Había que jugar X.» al final (la interfaz lo
    muestra en «La mejor era X» y en un ejercicio delataría la solución). Regla en SPEC §5.1.
  - Ajustes sin botones «Guardar»: cuentas al salir del campo o tras 1,2 s, solo si cambiaron;
    entrenamiento al cambiar. Aviso discreto «Guardado» (`useAutoSave`, `SaveNote`).
- **Sonido (Web Audio, `src/feedback/sound.ts`):** sin archivos; cada evento es una receta de
  golpes de madera (ruido filtrado + golpe grave) y tonos con envolventes cortas. El
  AudioContext se crea en el primer gesto (pointerdown/keydown). Bus de eventos
  (`src/feedback/events.ts`): jugada/captura/jaque/enroque/coronación (una por jugada, el jaque
  manda), ilegal, victoria/derrota/tablas, acierto/fallo, sesión terminada, consecuencia.
  Emisores: `usePlayGame` (jugada propia), `usePlayFeedback` (jugadas del bot y fin),
  `ReviewBoard` (pasos sueltos: revisión, variantes, «Ver por qué», «Pruébalo tú»; los saltos
  no suenan), `useWhyPlayer` (consecuencia), `Exercise`/`TrainPage`.
- **Ajustes de sonido:** `/api/settings/ui` amplía con `sound`, `volume` (0-100) y
  `reduced_motion`; el valor por defecto del sonido sale de `UI_SOUND_DEFAULT` (la e2e lo pone a
  0). Sección «Sonido y animaciones» en Ajustes (con «Probar») e icono en la cabecera.
- **Feedback visual (`src/components/board/fx.tsx`, CSS en `index.css`):** temblor ante jugada
  ilegal y respuesta fallida, destello de captura, anillo del jaque (una vez por posición),
  tarjeta de fin de partida (cerrable para ver el tablero), entrada suave de resultados y de la
  sesión terminada. `data-motion="reduced"` (ajuste o `prefers-reduced-motion`) las desactiva.
- **Tests:** Vitest de eventos, sonido con AudioContext simulado (desbloqueo, receta por evento,
  volumen, apagado), `usePlayFeedback`, preferencias (`data-motion`, guardado con pausa),
  icono de la cabecera, sección de Ajustes, sonido al navegar la revisión, casilla de captura;
  e2e `feedback.spec.ts` (sonido apagado por defecto, temblor, tarjeta de fin, fallo/acierto,
  sesión terminada, con capturas `e2e-artifacts/feedback-*.png`). Frontend 228, backend 404,
  e2e 24.
- **Deuda técnica:** si un test de API falla, la suite de pytest puede quedarse colgada (hilo
  de fondo del servicio de insights o de la cola sin parar); investigar.

## Pendiente / siguiente paso
- Fase 6.5: revisión del usuario (sonidos y feedback) y cierre.
- Fase 7 (despliegue en Raspberry Pi): plan y OK del usuario antes de empezar.
- Informe de la Fase 4: `docs/reports/explanations-fase4.html` (regenerar con
  `make explain-report`); no se ha regenerado tras los ajustes de cierre de la Fase 5 (cambian
  el nivel 2 comparativo y algunas clasificaciones).
  acciones del coach está preparada para "Profundizar" (Fase 4) y "Pruébalo tú" (Fase 5).

## Decisiones tomadas
- **Fase 5 (aprobadas por el usuario, 2026-11-26):** "!" reproduce la alternativa refutada, "!!"
  la entrega, ★ la mejor; sin consecuencia clara, 8 medias jugadas y resumen comparando
  evaluaciones sin cifras; 4 medias jugadas de estabilidad tras la consecuencia (no en mate).
  Cierre: igual de buena a Δ < 1; posiciones decididas (win% > 85 o < 15) por centipeones;
  coherencia entre análisis (valor guardado o búsqueda conjunta con los límites del análisis).
- **Fase 4 (aprobadas por el usuario, 2026-11-26):** una ganancia o pérdida solo se afirma si su
  punto de consecuencia está dentro de la línea y a ≤ 20 medias jugadas (el mismo límite que
  "Ver por qué"); ~25 ms por explicación, sin caché. Sin LLM: explicaciones siempre por
  plantilla.
- **Notación:** SAN en inglés (K, Q, R, B, N) en todo el proyecto (backend, MoveFacts,
  plantillas, prompts, UI). Explicaciones en español, jugadas en inglés.
- **Marcas de jugada:** el texto generado (LLM y plantillas) marca jugadas como `[[Nf3]]`;
  el backend las extrae y valida contra los hechos (fallo → reintento → plantilla); el frontend
  las renderiza como jugadas clicables en el tablero (Fase 4).
- **Rendimiento del análisis:** pool de motores en paralelo (Fase 2); nº de motores y tiempo
  por posición configurables en `config.py` / `.env`.
- **Orden de clasificación:** teoría → oportunidad perdida → brillante → gran jugada → mejor →
  umbrales de Δ.
- **Tareas:** `Makefile` (sin justfile).
- **Deshacer y pista:** en la Fase 1.
- **Fase 0:** un solo motor (pool en Fase 2); si Stockfish no arranca, la API arranca y
  `/api/health` devuelve 503;
  `make test` = pytest + Vitest, tests de integración con Stockfish se saltan si falta el binario.
- **Rutas bajo `/api`** (sustituye a la decisión inicial de rutas sin prefijo): el backend
  monta todo bajo `/api` y Vite hace proxy sin reescribir. Igual en dev y en producción.
- **Despliegue:** objetivo final una Raspberry Pi (ARM64) en la LAN, Tailscale opcional;
  nunca expuesta a internet. Nada de Docker/compose/despliegue hasta la Fase 8 (añadida al
  ROADMAP). Sin dependencias solo x86; todo ajuste de rendimiento del motor por `.env`.
- **Niveles** (Fase 1): Principiante ~800 (`Skill Level` 0, profundidad 1), Novato ~1100
  (`Skill Level` 3, profundidad 4), Club ~1500 (`UCI_Elo` 1500), Fuerte ~2000 (`UCI_Elo` 2000),
  Máximo (fuerza completa). Todos con tope `BOT_MOVETIME_S`. Opciones UCI temporales por
  búsqueda (python-chess las restaura).
- **Fin de partida:** triple repetición y 50 jugadas terminan la partida automáticamente, pero
  solo cuando han ocurrido de verdad (no al poder reclamarse con la siguiente jugada).
- **Tablas:** el bot acepta solo cuando se han jugado al menos 20 jugadas completas (40 medias
  jugadas) en la propia partida (`DRAW_MIN_MOVES`; en partidas desde FEN el número de jugada de
  la FEN no cuenta) y si su evaluación (su punto de vista) es ≤ +0,3 (`DRAW_ACCEPT_MAX_CP`).
- **Partida desde FEN:** posición legal y no terminada, validada en el backend; FEN vacío =
  posición inicial normal.
- **Deshacer:** quita tu última jugada y la respuesta del bot; solo en partidas en curso.
  **Pista:** casilla de la pieza a mover (búsqueda a fuerza completa, `HINT_TIME_S`). Ambas se
  activan al crear la partida, se cuentan y se anotan en el PGN (`[Assists "undo:N hint:N"]`).
- **El servidor manda:** python-chess valida; chess.js solo para vista previa/promoción.
- **BD sin migraciones:** `create_all` al arrancar; Alembic antes de la Fase 8. Cambiar el
  esquema implica borrar `data/whyfish.db` hasta entonces.
- **Reloj:** descartado (eliminado de SPEC §1.1).
- **Pruebas manuales aisladas:** nunca contra `data/whyfish.db` ni el `make dev` del usuario;
  base temporal (`DATABASE_URL`) y otro puerto, comprobando antes los puertos (CLAUDE.md).
- **Fase 2:** gran jugada = mejor jugada (no única ni recaptura obvia) con 2.ª opción ≥ 10
  peor o de otra categoría (ganado > 75, perdido < 25). Momentos clave centrados en el usuario
  (errores por Δ ≥ 5, luego ! y !!; nunca jugadas del bot), con parámetro de perspectiva.
  Brillante: cualquier pieza propia que quede en prise (SEE, neto de lo capturado) y antes no lo
  estuviera —o ya lo estuviera pero pudiera salvarse y no se hiciera—, o caída de material ≥ 2
  en un horizonte de 6 medias jugadas (se extiende si hay un intercambio en curso); win%
  posterior ≥ 45 (se quitó "o mejora clara", no definible). Teoría solo si Δ < 10 (el libro
  contiene trampas). El mate en una nunca es gran jugada (★). Δ desde el
  MultiPV si la jugada está entre las líneas; si no, evaluación de la posición siguiente; Δ ≥ 0.
  Posiciones terminales sin motor. Valores por defecto: 0,5 s/posición, MultiPV 3, pool
  = núcleos − 1 (1–4), 1 hilo y 32 MB por motor.
- **Repeticiones (viable, hecho):** el motor recibe la posición raíz desde la última jugada
  irreversible + las jugadas reversibles (python-chess envía `position fen … moves …`); la
  clave de caché es esa misma información, así que la caché sigue siendo por posición.
- **Fase 3:** Alembic ya (no esperar a la Fase 8); importar solo PGN; exploración CON
  evaluación del motor (endpoint reutilizable por el coach); Playwright para e2e con capturas
  en escritorio y móvil (Chromium, ~125 MB en `~/.cache/ms-playwright`). Pool de análisis
  compartido por análisis y evaluaciones; un análisis en curso hace esperar a las
  evaluaciones (cola de motores).
- **Fase 3.5 (UX):** Resumen antes de la revisión; la mejor jugada se muestra sola cuando la
  jugada no fue la mejor (excelente, buena, ?!, ?, ??, ✗) y nunca en ★, !, !!, libro; "Siguiente
  error" solo recorre errores del usuario; gráfica siempre en el panel; ceros de la tabla en
  gris tenue (~3:1, decisión consciente); jugadas sin clasificar resaltadas en blanco
  translúcido.
- **Tests de integración aparte:** marcador `integration`, `make test-integration`, tiempos de
  búsqueda reducidos; `make test` no los ejecuta.
- **Un comando UCI a la vez por motor:** todo acceso al motor pasa por el lock de
  `StockfishEngine`. Cualquier método nuevo (jugar, analizar) debe respetarlo.
- **Paquete de ajedrez:** se usa `chess` (nombre actual en PyPI); `python-chess` 1.999 es
  solo un alias de transición.
- **ESLint en vez de oxlint:** la plantilla actual de Vite trae oxlint; se sustituye por
  ESLint + Prettier según CLAUDE.md.
- **TypeScript fijado a ~6.0:** typescript-eslint 8.x aún no soporta TS 7 (peer `<6.1`).
- **jsdom fijado a ^29:** jsdom 30+ exige Node ≥ 24.15 (local: 24.14).
- `.env` se lee siempre de la raíz del repo; `STOCKFISH_PATH` debe ser ruta absoluta (no se expande `~`).

## Ideas futuras
- Explicaciones con LLM y coach con chat (antiguas Fases 5 y 6, ver ROADMAP).
- Nivel **"Personalizado"** con selector de Elo (1320–3190, rango de `UCI_Elo` en Stockfish 19).

## Deuda técnica / dudas abiertas
- **Corregido (2026-11-26): brillantes falsos.** 8.Bd2 en jaque, 21.Nd6 (pieza "atacada" solo
  por el rey, defendida) y 27.Ke1 (partida 6) y 5… Bd6 (partida 1) salían !!. Sacrificio = captura
  legal con SEE favorable al rival + material resuelto por quiescencia + alternativa que lo
  conserva + verificación con las líneas del motor (o cota del MultiPV). Ver SPEC §3.1.
- **Decidido (2026-11-26):** sin !! si ya ibas por debajo en material; cota del MultiPV OK; "!"
  más estricta (win% previo < 85, no capturar una pieza dejada en prise).
- "Pieza atrapada" como punto de consecuencia: solo se detecta cuando la línea la captura.
- Explicaciones genéricas en ?! posicionales sin hechos (el informe las marca "faltan hechos").
- Desviación, sobrecarga y rayos X sin detectar (SPEC §4).
- Elo de Principiante/Novato aproximado y sin calibrar.
- Fixture frágil: Kasparov 24.Rxd4 queda en ~46,3 % con umbral 45; otra versión de Stockfish
  podría cambiarlo. Si un fixture cambia tras actualizar el motor, revisar con el usuario.
- Insignias con "!!", "?!"… dibujadas como texto SVG: dependen de que cargue Inter (local).
- Las evaluaciones de exploración esperan si hay un análisis en curso usando todos los motores.
- Los tests rápidos del backend tardan ~13 s (cada app de prueba ejecuta las migraciones).
- Cabeceras PGN en las partidas jugadas: el `Event` es "whyfish" y la `Date` la de creación.
- El libro tarda ~1,8 s en cargarse la primera vez (después queda en memoria).
- SQLite se usa con sesión síncrona dentro de endpoints async: bloquea el event loop unos ms
  por petición. Aceptable para un solo usuario; revisar si molesta en la Fase 2 (SSE).
- Starlette avisa de que `httpx` está deprecado para `TestClient` en favor de `httpx2`.
  Cambio pendiente (en esta sesión no se aplicó); de momento solo es un warning.
- Revisar la subida a TypeScript 7 cuando typescript-eslint lo soporte.
- Si un ping vence por timeout, python-chess cancela el comando y el protocolo puede quedar
  inconsistente; hoy se reporta 503, pero no hay reinicio automático del motor.
- Con `--reload`, cada recarga del backend reinicia Stockfish (aceptable en dev).
