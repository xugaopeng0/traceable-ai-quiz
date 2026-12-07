// 管理员教师管理验收：登录 → 创建教师 → 列表出现；教师登录无管理员入口；接口 403。
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

const base = 'http://127.0.0.1:18080'
const env = parseEnv(readFileSync('.env', 'utf8'))
const results = []
const record = (name, pass, detail = '') => {
  results.push({ name, pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` | ${detail}` : ''}`)
}

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
const errors = []
page.on('pageerror', error => errors.push(String(error)))

await page.goto(base, { waitUntil: 'networkidle' })
await page.getByLabel('账号').fill(env.ADMIN_USERNAME)
await page.getByLabel('密码').fill(env.ADMIN_PASSWORD)
await page.locator('button[type=submit]').click()
await page.waitForLoadState('networkidle')
await page.waitForTimeout(800)
await page.screenshot({ path: 'tmp/ui-shots/60-admin.png', fullPage: true })

record('管理员看到教师管理', await page.getByRole('heading', { name: '教师管理' }).count() === 1)
record('管理员看不到班级切换', await page.locator('button.class-switch').count() === 0)
record('无页面异常', errors.length === 0, errors.slice(0, 2).join(' | '))

const username = `ui_t_${Date.now().toString(36)}`
await page.getByLabel('账号').fill(username)
await page.getByLabel('姓名').fill('界面验收教师')
await page.getByLabel('初始密码').fill('teacher-pass-2026')
await page.getByRole('button', { name: '创建教师' }).click()
await page.waitForTimeout(1200)
const rowVisible = await page.getByRole('cell', { name: username }).count() === 1
record('创建后列表出现新教师', rowVisible, `username=${username}`)
record('显示创建成功提示', (await page.locator('[role=status]').innerText().catch(() => '')).includes('已创建'))

// 新教师登录：能看到教师界面，且没有管理员入口。
await page.getByRole('button', { name: '退出登录' }).click()
await page.getByLabel('账号').waitFor()
await page.getByLabel('账号').fill(username)
await page.getByLabel('密码').fill('teacher-pass-2026')
await page.locator('button[type=submit]').click()
await page.getByRole('button', { name: '退出登录' }).waitFor()
await page.waitForTimeout(400)
record('教师登录无教师管理入口', await page.getByRole('heading', { name: '教师管理' }).count() === 0)
record('教师看到班级切换', await page.locator('button.class-switch').count() === 1)

// 教师调管理员接口必须 403。
const token = (await (await fetch(`${base}/api/auth/token`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username, password: 'teacher-pass-2026' }),
})).json()).token
const forbidden = await fetch(`${base}/api/admin/teachers`, { headers: { Authorization: `Bearer ${token}` } })
record('教师调管理员接口 403', forbidden.status === 403, `status=${forbidden.status}`)

await browser.close()
console.log(JSON.stringify({ passed: results.filter(item => item.pass).length, total: results.length }))
process.exitCode = results.every(item => item.pass) ? 0 : 1
