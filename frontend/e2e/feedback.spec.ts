import { expect, test, type Page } from '@playwright/test'

/**
 * Feedback (phase 6.5) with the sound off (UI_SOUND_DEFAULT=0 in the e2e backend): illegal move,
 * end-of-game card, wrong / right answer and finished session. Screenshots in e2e-artifacts/.
 * Only desktop-1366: the training state is shared by every project of the run.
 */

// 2...Qh4?? hangs the queen and white misses 3.Nxh4: a ✗ exercise (the answer is Nxh4).
const MISSED = `[Event "Feedback"]
[White "Yo"]
[Black "Rival"]
[Result "1/2-1/2"]

1. e4 e5 2. Nf3 Qh4 3. d3 Qd8 1/2-1/2
`

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-1366' || browserName !== 'chromium', '1366 only')
})

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `e2e-artifacts/feedback-${name}.png`, fullPage: true })

async function drag(page: Page, board: string, from: string, to: string) {
  const centre = async (sq: string) => {
    const box = await page.locator(`#${board}-square-${sq}`).boundingBox()
    if (!box) throw new Error(`square ${sq} not found`)
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const a = await centre(from)
  const b = await centre(to)
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(b.x, b.y, { steps: 8 })
  await page.mouse.up()
}

test('sound starts off in the tests; the header toggle shows it', async ({ page }) => {
  const ui = (await (await page.request.get('/api/settings/ui')).json()) as { sound: boolean }
  expect(ui.sound).toBe(false)
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Activar sonidos' })).toBeVisible()
})

test('play: illegal move shakes the board; the end of the game shows a card', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Empezar' }).click()
  await expect(page).toHaveURL(/\/play\/\d+/)
  await expect(page.getByText(/Te toca/)).toBeVisible({ timeout: 30_000 })
  const board = page.getByTestId('play-board')
  await drag(page, 'play-board', 'e2', 'e5') // illegal
  await expect(board).toHaveClass(/fx-shake/)
  await expect(board).not.toHaveClass(/fx-shake/, { timeout: 2000 })

  await page.getByRole('button', { name: 'Abandonar' }).click()
  await page.getByRole('button', { name: 'Sí, abandonar' }).click()
  const card = page.getByRole('dialog', { name: 'Fin de la partida' })
  await expect(card).toContainText('Has perdido')
  await expect(card).toContainText('Por abandono')
  await expect(card.getByRole('button', { name: 'Analizar partida' })).toBeVisible()
  await page.waitForTimeout(400)
  await shot(page, 'game-over')
  await card.getByRole('button', { name: 'Ver el tablero' }).click()
  await expect(card).toBeHidden()
})

test('training: wrong answer, right answer and finished session', async ({ page }) => {
  test.setTimeout(180_000)
  await page.goto('/import')
  await page.getByLabel('Pega el PGN').fill(MISSED)
  await page.getByLabel('Blancas').check()
  await page.getByRole('button', { name: 'Importar y analizar' }).click()
  await expect(page.getByRole('button', { name: 'Empezar revisión' })).toBeVisible({
    timeout: 90_000,
  })

  const exercise = page.getByRole('region', { name: 'Ejercicio' })
  await expect(async () => {
    await page.goto('/train?error_kind=missed_gain&phase=opening')
    await expect(exercise).toContainText('El rival acaba de cometer un error', { timeout: 2000 })
  }).toPass({ timeout: 60_000 })

  // Wrong: the board shakes and the answer is marked.
  await drag(page, 'review-board', 'a2', 'a3')
  const result = exercise.getByRole('status', { name: 'Resultado' })
  await expect(result).toContainText('a3 no es la mejor jugada')
  await expect(page.getByTestId('review-board')).toHaveClass(/fx-shake/)
  await page.waitForTimeout(400)
  await shot(page, 'exercise-wrong')

  // The failed exercise comes back at the end of the session: right this time.
  await exercise.getByRole('button', { name: /Siguiente/ }).click()
  await expect(exercise).toContainText('El rival acaba de cometer un error')
  await drag(page, 'review-board', 'f3', 'h4')
  await expect(exercise.getByRole('status', { name: 'Resultado' })).toContainText('¡Bien visto!')
  await page.waitForTimeout(400)
  await shot(page, 'exercise-right')

  await exercise.getByRole('button', { name: /Siguiente/ }).click()
  const done = page.getByRole('status', { name: 'Sesión terminada' })
  await expect(done).toBeVisible()
  await page.waitForTimeout(400)
  await shot(page, 'session-complete')
})
