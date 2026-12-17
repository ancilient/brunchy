import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

// Needs a staging backend with dev login, fixed OTP 123456 and the seed data named in the backend handover (section 13).
const SHOTS = process.env.SHOTS_DIR // optional: save a screenshot of each page

const ACCOUNTS = { admin: 'admin', manager: 'manager', finance: 'Finance (read-only money)', content: 'Content & ads editor' } as const

async function signIn(page: Page, who: keyof typeof ACCOUNTS) {
  await page.goto('/signin')
  await page.evaluate(() => localStorage.clear())
  await page.getByRole('button', { name: `Dev sign-in as ${ACCOUNTS[who]}` }).click()
  const otp = page.getByLabel('Verification code')
  const home = page.getByRole('heading', { name: 'Overview' })
  // Accounts with 2FA get an OTP step; the dev backend uses 123456.
  await expect(otp.or(home)).toBeVisible()
  if (await otp.isVisible()) {
    await otp.fill('123456')
    await page.getByRole('button', { name: 'Verify' }).click()
  }
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
}

function trackErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  // 401 = silent refresh with no session yet; 403 = deliberate permission checks below.
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 40[13]/.test(m.text())) errors.push(m.text()) })
  return errors
}

const PAGES: [string, string][] = [
  ['Orders & bills', 'Orders & bills'], ['Payments & refunds', 'Payments & refunds'], ['Vendor settlements', 'Vendor settlements'],
  ['Reports & analytics', 'Reports & analytics'], ['Canteens & stalls', 'Canteens'], ['Menu & approvals', 'Menu & approvals'],
  ['Ad slots', 'Ad slots'], ['Notifications', 'Notifications'], ['Users & vendors', 'Users & vendors'], ['Support & reviews', 'Support & reviews'],
  ['Team & access', 'Team & access'], ['Fees & app settings', 'Fees & app settings'], ['System & security', 'System & security'], ['Audit log', 'Audit log'],
]

test('admin: 2FA sign-in, every page opens without errors', async ({ page }) => {
  const errors = trackErrors(page)
  await signIn(page, 'admin')
  await expect(page.getByText('Brunchy earnings').first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Outlets today' })).toBeVisible()
  await expect(page.locator('section', { hasText: 'Outlets today' }).locator('tbody tr')).toHaveCount(7)
  if (SHOTS) { await page.waitForTimeout(1600); await page.screenshot({ path: `${SHOTS}/overview.png`, fullPage: true }) }
  for (const [nav, heading] of PAGES) {
    await page.getByRole('link', { name: nav }).click()
    await expect(page.getByRole('heading', { name: heading, exact: true }).first()).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(await page.locator('body').innerText()).not.toMatch(/â€|Ã|Â/) // no double-encoded text
    if (SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOTS}/${nav.replace(/\W+/g, '_')}.png`, fullPage: true }) }
  }
  for (const tab of ['Growth', 'Revenue by canteen', 'Sales summary', 'Stall performance', 'Item sales', 'Peak hours', 'Operations', 'Students', 'Payments', 'Cancellations & rejections', 'Vendor settlement']) {
    await page.goto('/reports')
    await page.getByRole('tab', { name: tab, exact: true }).click()
    await page.waitForLoadState('networkidle')
    await expect(page.getByText('Loading…')).toHaveCount(0)
    if (SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${SHOTS}/report_${tab.replace(/\W+/g, '_')}.png`, fullPage: true }) }
  }
  expect(errors).toEqual([])
})

test('orders: find a bill, see breakdown, add note, reassign status, export CSV', async ({ page }) => {
  await signIn(page, 'admin')
  await page.getByRole('link', { name: 'Orders & bills' }).click()
  await page.getByLabel(/^Status/).selectOption('preparing')
  // Wait for the filtered rows (the old page stays visible while the new one loads).
  const firstBill = page.locator('tbody tr', { hasText: 'preparing' }).filter({ hasNotText: 'TEST-' }).first()
  await expect(firstBill).toBeVisible()
  const billNo = (await firstBill.locator('td').first().innerText()).trim()
  await page.getByRole('searchbox').first().fill(billNo)
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await page.locator('tbody tr').first().click()
  await expect(page.getByRole('heading', { name: 'Status timeline' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Amount breakdown' })).toBeVisible()
  await expect(page.getByText('Net to vendor')).toBeVisible()
  await expect(page.getByText('GST on commission')).toBeVisible()
  await page.getByRole('button', { name: 'Add note' }).click()
  await page.getByRole('dialog').last().getByLabel(/Note/).fill('Student called about delay')
  await page.getByRole('dialog').last().getByRole('button', { name: 'Add note' }).click()
  await expect(page.getByText('Student called about delay').first()).toBeVisible()
  await page.getByRole('button', { name: 'Change status' }).click()
  await page.getByRole('dialog').last().getByLabel('New status').selectOption('ready')
  await page.getByRole('dialog').last().getByLabel(/Reason/).fill('Vendor app offline')
  await page.getByRole('dialog').last().getByRole('button', { name: 'Change status' }).click()
  await expect(page.getByRole('heading', { name: /Bill .* ready/ })).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/bill_drawer.png` })
  await page.keyboard.press('Escape')

  await page.getByLabel(/^Status/).selectOption('')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()])
  expect(download.suggestedFilename()).toMatch(/^brunchy_bills_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/)
  const csv = readFileSync(await download.path())
  expect(csv.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf])) // UTF-8 BOM
  expect(csv.toString('utf8')).toContain(billNo)
})

test('refunds: approve and complete, shows who approved, then audit log', async ({ page }) => {
  await signIn(page, 'admin')
  await page.getByRole('link', { name: 'Payments & refunds' }).click()
  const row = page.locator('tbody tr').first()
  await row.getByRole('button', { name: 'Approve' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByLabel('Status').selectOption('approved')
  await expect(page.locator('tbody tr').first()).toContainText('Asha Menon')
  await page.locator('tbody tr').first().getByRole('button', { name: 'Complete' }).click()
  await page.getByLabel('Refund reference').fill('UPI123456')
  await page.getByRole('dialog').getByRole('button', { name: 'Mark completed' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('link', { name: 'Audit log' }).click()
  await expect(page.getByRole('cell', { name: 'admin_refund_complete' }).first()).toBeVisible()
  await expect(page.getByRole('cell', { name: 'admin_refund_approve' }).first()).toBeVisible()
})

test('emergency stop needs the stall name typed', async ({ page }) => {
  await signIn(page, 'admin')
  await page.getByRole('link', { name: 'Canteens & stalls' }).click()
  const row = page.locator('tr', { hasText: 'Cabin 2 Rolls' })
  await row.getByRole('button', { name: 'Emergency stop' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/Reason/).fill('Gas leak drill')
  const confirm = dialog.getByRole('button', { name: 'Stop and refund' })
  await expect(confirm).toBeDisabled()
  await dialog.getByLabel(/Type/).fill('Cabin 2 Rolls')
  await confirm.click()
  await expect(dialog).toHaveCount(0)
  await expect(row.getByText('closed')).toBeVisible()
})

test('settlements: approve, mark paid with UTR, statement PDF opens', async ({ page }) => {
  await signIn(page, 'admin')
  await page.getByRole('link', { name: 'Vendor settlements' }).click()
  await page.getByLabel('Status').selectOption('pending')
  const row = page.locator('tbody tr').first()
  const stall = (await row.locator('td').nth(2).innerText()).split('\n')[0]
  await row.getByRole('button', { name: 'Approve' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByLabel('Status').selectOption('approved')
  await page.locator('tbody tr', { hasText: stall }).first().getByRole('button', { name: 'Mark paid' }).click()
  await page.getByLabel('Bank reference (UTR)').fill('UTR998877')
  await page.getByRole('dialog').getByRole('button', { name: 'Mark paid' }).click()
  await page.getByLabel('Status').selectOption('paid')
  await expect(page.getByText('UTR998877')).toBeVisible()
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.locator('tbody tr', { hasText: 'UTR998877' }).getByRole('button', { name: /PDF/ }).click()])
  await expect(popup.getByRole('heading', { name: 'Settlement statement' })).toBeVisible()
  await expect(popup.getByText('Tax invoice: Brunchy commission')).toBeVisible()
  await popup.close()
})

test('manager: scoped to own canteen, no admin-only screens', async ({ page }) => {
  const errors = trackErrors(page)
  await signIn(page, 'manager')
  await expect(page.getByLabel('Canteen')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Fees & app settings' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Team & access' })).toHaveCount(0)
  await expect(page.getByRole('cell', { name: 'Chinese', exact: true })).toHaveCount(0) // Sub Canteen stall
  await page.goto('/settings')
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
  // The API itself refuses another canteen's data.
  const status = await page.evaluate(async () => {
    const s = await fetch('http://localhost:4000/api/v1/auth/refresh', { method: 'POST', credentials: 'include' }).then((r) => r.json())
    return fetch('http://localhost:4000/api/v1/admin/overview?canteenId=2', { headers: { Authorization: `Bearer ${s.accessToken}` } }).then((r) => r.status)
  })
  expect(status).toBe(403)
  expect(errors).toEqual([])
})

test('finance: read-only money, contact data masked, no settings', async ({ page }) => {
  await signIn(page, 'finance')
  await expect(page.getByRole('link', { name: 'Fees & app settings' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Ad slots' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Payments & refunds' }).click()
  await expect(page.getByText('Read-only: your account can view money data')).toBeVisible()
  await expect(page.locator('tbody tr').first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Initiate refund' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Orders & bills' }).click()
  await page.locator('tbody tr').first().click()
  await expect(page.getByText(/^.•••@students\.example\.edu$/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cancel and refund' })).toHaveCount(0)
})

test('ads: upload, crop to 16:7, preview, publish', async ({ page }) => {
  await signIn(page, 'content')
  await page.getByRole('link', { name: 'Ad slots' }).click()
  await page.getByRole('button', { name: 'New ad' }).click()
  const dialog = page.getByRole('dialog')
  // A 1200×1200 PNG made in the page, so the test needs no fixture file.
  const png = await page.evaluate(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 1200, height: 1200 })
    const g = c.getContext('2d')!
    g.fillStyle = '#0f766e'; g.fillRect(0, 0, 1200, 1200); g.fillStyle = '#fff'; g.fillRect(300, 300, 600, 600)
    return c.toDataURL('image/png').split(',')[1]
  })
  await dialog.getByLabel(/Image/).setInputFiles({ name: 'ad.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(dialog.getByLabel('Cropped preview')).toBeVisible()
  const box = await dialog.getByLabel('Cropped preview').evaluate((el: HTMLCanvasElement) => el.width / el.height)
  expect(box).toBeCloseTo(16 / 7, 2)
  await dialog.getByLabel('Zoom').fill('1.5')
  await dialog.getByLabel('Advertiser name *').fill('Campus Gym')
  await dialog.getByLabel('URL *').fill('https://example.com/gym')
  const now = new Date(Date.now() + 330 * 60000)
  const local = (d: Date) => d.toISOString().slice(0, 16)
  // After the seeded featured ad ends (4 days from seed time).
  await dialog.getByLabel('Show from (IST) *').fill(local(new Date(now.getTime() + 6 * 86400000)))
  await dialog.getByLabel('Show until (IST) *').fill(local(new Date(now.getTime() + 9 * 86400000)))
  await dialog.getByRole('button', { name: 'Preview' }).click()
  await expect(dialog.getByText('Preview in the cart')).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ad_editor.png` })
  await dialog.getByRole('button', { name: 'Publish' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Campus Gym')).toBeVisible()
  await expect(page.locator('li', { hasText: 'Campus Gym' }).getByText('scheduled')).toBeVisible()
})

test('settings: change fee, add coupon, test mode order excluded from dashboard', async ({ page }) => {
  await signIn(page, 'admin')
  await page.getByRole('link', { name: 'Fees & app settings' }).click()
  await page.getByLabel('Convenience fee (% of item total)').fill('7')
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()
  await page.getByRole('tab', { name: 'Coupons' }).click()
  await page.getByRole('button', { name: 'New coupon' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Code *').fill('EXAM25')
  await dialog.getByLabel('Value (% or ₹) *').fill('25')
  await dialog.getByLabel('Expires (IST) *').fill(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16))
  await dialog.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByRole('cell', { name: 'EXAM25' })).toBeVisible()

  await page.getByRole('link', { name: 'Overview' }).click()
  const tile = page.locator('.card', { hasText: "Today's orders" }).locator('.text-2xl')
  const before = await tile.innerText()
  await page.getByRole('link', { name: 'System & security' }).click()
  await page.getByRole('tab', { name: 'Test mode' }).click()
  await page.getByRole('button', { name: 'Turn test mode on' }).click()
  await page.getByRole('button', { name: 'Place a test order' }).click()
  await expect(page.getByText(/Placed test order TEST-/)).toBeVisible()
  await page.getByRole('link', { name: 'Overview' }).click()
  await expect(tile).toHaveText(before)
  await page.getByRole('link', { name: 'Orders & bills' }).click()
  await page.getByLabel('Test orders').selectOption('only')
  await expect(page.locator('tbody tr').first()).toContainText('TEST-')
})

test('team: contact-data access list and auto logout after idle', async ({ page }) => {
  await page.clock.install()
  await signIn(page, 'admin')
  await page.getByRole('link', { name: 'Team & access' }).click()
  const box = page.locator('section', { hasText: 'Who can see student contact data' })
  await expect(box.getByText('Asha Menon')).toBeVisible()
  await expect(box.getByText('Kiran Rao')).toHaveCount(0)
  await page.clock.fastForward('16:00')
  await expect(page.getByText('You were signed out after a period of inactivity.')).toBeVisible()
})

test('approvals: vendor change requests reach the queue', async ({ page }) => {
  await signIn(page, 'admin')
  await page.getByRole('link', { name: 'Menu & approvals' }).click()
  await page.getByRole('tab', { name: /Approval queue/ }).click()
  await expect(page.getByText('Change request').first()).toBeVisible()
})

test('content editor: orders access opens only the cancellations report', async ({ page }) => {
  await signIn(page, 'content')
  await page.getByRole('link', { name: 'Reports & analytics' }).click()
  await expect(page.getByRole('heading', { name: 'Reports & analytics' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Cancellations & rejections' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Growth' })).toHaveCount(0)
  await expect(page.getByText(/Zoho Books/)).toHaveCount(0)
})

test('festival theme: end before start is refused', async ({ page }) => {
  await signIn(page, 'admin')
  await page.getByRole('link', { name: 'Fees & app settings' }).click()
  await page.getByRole('tab', { name: 'App switches & theme' }).click()
  await page.getByLabel('Start (IST)').fill('2030-01-10T10:00')
  await page.getByLabel('End (IST)').fill('2030-01-09T10:00')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toHaveText('The festival theme must end after it starts.')
})
