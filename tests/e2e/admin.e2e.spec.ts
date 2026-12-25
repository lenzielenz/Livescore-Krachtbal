import { test, expect, Page } from '@playwright/test'
import { login } from '../helpers/login'
import { seedTestUser, cleanupTestUser, testUser } from '../helpers/seedUser'

// Serieel: alle tests delen dezelfde pagina en login. Ruime timeout omdat élke admin-route bij
// `pnpm dev` pas bij het eerste bezoek compileert — met de standaard 30 s faalt dat op compileertijd
// in plaats van op een echt probleem.
test.describe.configure({ mode: 'serial', timeout: 120_000 })

test.describe('Admin Panel', () => {
  let page: Page

  test.beforeAll(async ({ browser }) => {
    // De ruime timeout hierboven geldt niet voor deze hook, en hier compileert de eerste admin-route.
    test.setTimeout(120_000)
    await seedTestUser()

    const context = await browser.newContext()
    page = await context.newPage()

    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    await cleanupTestUser()
  })

  test('can navigate to dashboard', async () => {
    await page.goto('http://localhost:3000/admin')
    await expect(page).toHaveURL('http://localhost:3000/admin')
    const dashboardArtifact = page.locator('span[title="Dashboard"]').first()
    await expect(dashboardArtifact).toBeVisible()
  })

  test('can navigate to list view', async () => {
    await page.goto('http://localhost:3000/admin/collections/users')
    await expect(page).toHaveURL('http://localhost:3000/admin/collections/users')
    // De admin draait in het Nederlands: de collectie heet "Gebruikers" (zie Users.ts labels).
    const listViewArtifact = page.locator('h1', { hasText: 'Gebruikers' }).first()
    await expect(listViewArtifact).toBeVisible()
  })

  test('can navigate to edit view', async () => {
    await page.goto('http://localhost:3000/admin/collections/users/create')
    await expect(page).toHaveURL(/\/admin\/collections\/users\/[a-zA-Z0-9-_]+/)
    const editViewArtifact = page.locator('input[name="email"]')
    await expect(editViewArtifact).toBeVisible({ timeout: 60_000 })
  })
})
