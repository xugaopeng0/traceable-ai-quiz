// 上传回归：小文件、超过 2 MiB 的文件必须成功；空文本与伪造格式必须被拒绝。
// 背景：api 容器根文件系统只读且此前没有可写 /tmp，multipart 超过 2 MiB 落盘失败，
// 会误报 400「上传请求无效」。本脚本专门覆盖这个边界。
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

const base = process.env.BASE_URL ?? 'http://127.0.0.1:18080'
const env = parseEnv(readFileSync('.env', 'utf8'))
const results = []
const record = (name, pass, detail = '') => {
  results.push({ name, pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` | ${detail}` : ''}`)
}

async function call(method, path, { token, body } = {}) {
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  })
  const text = await response.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { /* 非 JSON */ }
  return { status: response.status, json, text }
}

const adminToken = (await call('POST', '/auth/token', { body: { username: env.ADMIN_USERNAME, password: env.ADMIN_PASSWORD } })).json?.token
const username = `up_${Date.now().toString(36)}`
const created = await call('POST', '/admin/teachers', { token: adminToken, body: { username, name: '上传回归教师', password: 'upload-pass-2026' } })
record('创建教师', created.status === 201, `status=${created.status}`)
const teacherToken = (await call('POST', '/auth/token', { body: { username, password: 'upload-pass-2026' } })).json?.token
const classroom = await call('POST', '/classes', { token: teacherToken, body: { name: `上传回归班 ${username}`, description: '' } })
record('创建班级', classroom.status === 201, `status=${classroom.status}`)
const classID = classroom.json?.id

const upload = async (filename, type, bytes, title) => {
  const form = new FormData()
  form.append('file', new Blob([bytes], { type }), filename)
  form.append('title', title)
  return call('POST', `/classes/${classID}/handouts`, { token: teacherToken, body: form })
}

const small = await upload('small.txt', 'text/plain', Buffer.from('OSI 七层模型回归文本。\n'), '小文件')
record('小文件上传 201', small.status === 201, `status=${small.status}`)

const bigBytes = Buffer.from('大文件落盘边界回归'.repeat(250000)) // 约 6.4 MiB
const big = await upload('big.txt', 'text/plain', bigBytes, '大文件')
record('超过 2 MiB 的文件上传 201', big.status === 201, `bytes=${bigBytes.length} status=${big.status} body=${big.text.slice(0, 80)}`)

const empty = await upload('empty.txt', 'text/plain', Buffer.alloc(0), '空文本')
record('空文本被拒绝（400 非空校验）', empty.status === 400 && (empty.json?.error ?? '').includes('非空'), `status=${empty.status}`)

const fake = await upload('fake.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  Buffer.concat([Buffer.from('PK\u0003\u0004'), Buffer.alloc(80, 0)]), '伪造格式')
record('伪造格式被拒绝（400 内容校验）', fake.status === 400 && (fake.json?.error ?? '').includes('不匹配'), `status=${fake.status}`)

console.log(JSON.stringify({ passed: results.filter(item => item.pass).length, total: results.length }))
process.exitCode = results.every(item => item.pass) ? 0 : 1
