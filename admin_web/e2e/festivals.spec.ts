import { expect, test, type Page } from '@playwright/test'
import type { FestivalTheme } from '../src/lib/types'

const christmas: FestivalTheme = {
  enabled: false, name: 'Christmas', primaryColor: '#F6C343', bannerUrl: null,
  startAt: '2026-12-15T18:30:00.000Z', endAt: '2026-12-30T18:29:00.000Z',
}

async function openFestival(page: Page, permission: 'edit' | 'view', initial = christmas) {
  let festivalTheme = { ...initial }
  const writes: Record<string, unknown>[] = []
  await page.clock.setFixedTime(new Date('2026-12-17T12:00:00Z'))
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/v1/auth/refresh') {
      return route.fulfill({ json: { accessToken: 'local-test', user: { id: 1, name: 'Tester', role: 'admin', permissions: { settings: permission } } } })
    }
    if (url.pathname === '/api/v1/admin/settings') {
      if (route.request().method() === 'PATCH') {
        const body = route.request().postDataJSON()
        writes.push(body)
        if (body.festivalTheme) festivalTheme = body.festivalTheme
      }
      return route.fulfill({ json: { festivalTheme, minAppVersion: '1.0.0', latestAppVersion: '1.0.0', updateMessage: '' } })
    }
    if (url.origin === 'http://localhost:5173' && !url.pathname.startsWith('/api/')) return route.continue()
    return route.abort()
  })
  await page.goto('/festivals')
  return writes
}

test('festival dates, activation, end and app settings use isolated writes', async ({ page }) => {
  const writes = await openFestival(page, 'edit')
  const card = page.getByRole('region', { name: 'Christmas' })
  const dialog = page.getByRole('dialog')
  const end = card.getByLabel('Ends (IST)')
  await expect(end).toHaveValue('2026-12-30T23:59')
  await end.fill('2026-12-01T00:00')
  await card.getByRole('button', { name: 'Save dates' }).click()
  await expect(card.getByRole('alert')).toContainText('end must be after')
  expect(writes).toHaveLength(0)
  await end.fill('2026-12-31T23:59')
  await card.getByRole('button', { name: 'Save dates' }).click()
  await expect(card.getByRole('status')).toContainText('Dates saved')
  const saved = { ...christmas, endAt: '2026-12-31T18:29:00.000Z' }
  expect(writes[0]).toEqual({ festivalTheme: saved })
  await card.getByRole('button', { name: 'Activate' }).click()
  await dialog.getByRole('button', { name: 'Activate' }).click()
  await expect(card.getByText('Live', { exact: true })).toBeVisible()
  expect(writes[1]).toEqual({ festivalTheme: { ...saved, enabled: true } })
  await page.goto('/settings?tab=app')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Saved')
  expect(writes[2]).toEqual({ maintenanceMode: false, orderingPaused: false, forceUpdate: false, minAppVersion: '1.0.0', latestAppVersion: '1.0.0', updateMessage: '' })
  await page.getByRole('navigation').getByRole('link', { name: 'Festival themes' }).click()
  await end.fill('')
  await card.getByRole('button', { name: 'End now' }).click()
  await dialog.getByRole('button', { name: 'End now' }).click()
  await expect(card.getByText('Off', { exact: true })).toBeVisible()
  expect(writes[3]).toEqual({ festivalTheme: saved })
})

test('future festival can be scheduled and cancelled', async ({ page }) => {
  await openFestival(page, 'edit')
  const card = page.getByRole('region', { name: 'Christmas' })
  await card.getByLabel('Starts (IST)').fill('2026-12-24T00:00')
  await card.getByRole('button', { name: 'Activate' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Activate' }).click()
  await expect(card.getByText('Scheduled', { exact: true })).toBeVisible()
  await card.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel theme' }).click()
  await expect(card.getByText('Off', { exact: true })).toBeVisible()
})

test('view-only settings access cannot edit festival dates or activate', async ({ page }) => {
  const writes = await openFestival(page, 'view')
  await expect(page.getByLabel('Starts (IST)')).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Activate' })).toHaveCount(0)
  expect(writes).toHaveLength(0)
})
