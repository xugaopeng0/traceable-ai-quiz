// 组卷选材 PDF 回归：上传真实 PDF → 等知识库索引 ready → /quiz/sources 出现该讲义。
// 背景：worker 镜像缺 poppler 时，PDF 索引直接 failed(unsupported)，组卷永远显示空选项。
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

const base = process.env.BASE_URL ?? 'http://127.0.0.1:18080'
const env = parseEnv(readFileSync('.env', 'utf8'))
const results = []
const record = (name, pass, detail = '') => {
  results.push({ name, pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` | ${detail}` : ''}`)
}

function buildTwoPagePDF() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 5 0 R /Resources << /Font << /F1 7 0 R >> >> >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 6 0 R /Resources << /Font << /F1 7 0 R >> >> >>',
    null, null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  const streams = {
    4: 'BT /F1 20 Tf 40 120 Td (OSI reference model has seven layers.) Tj ET',
    5: 'BT /F1 20 Tf 40 120 Td (HTTP default port is 80.) Tj ET',
  }
  let body = '%PDF-1.4\n'
  const offsets = []
  objects.forEach((value, index) => {
    offsets[index] = Buffer.byteLength(body)
    if (value === null) {
      const stream = streams[index]
      body += `${index + 1} 0 obj\n<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream\nendobj\n`
      return
    }
    body += `${index + 1} 0 obj\n${value}\nendobj\n`
  })
  const xrefStart = Buffer.byteLength(body)
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  offsets.forEach(offset => { body += `${String(offset).padStart(10, '0')} 00000 n \n` })
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  return Buffer.from(body, 'binary')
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
const username = `pdf_${Date.now().toString(36)}`
await call('POST', '/admin/teachers', { token: adminToken, body: { username, name: 'PDF 选材教师', password: 'pdf-pass-2026' } })
const teacherToken = (await call('POST', '/auth/token', { body: { username, password: 'pdf-pass-2026' } })).json?.token
const classroom = await call('POST', '/classes', { token: teacherToken, body: { name: `PDF 选材班 ${username}`, description: '' } })
record('创建教师与班级', classroom.status === 201, `status=${classroom.status}`)
const classID = classroom.json?.id

const pdf = buildTwoPagePDF()
const form = new FormData()
form.append('file', new Blob([pdf], { type: 'application/pdf' }), 'quiz-source.pdf')
form.append('title', '组卷选材 PDF')
const uploaded = await call('POST', `/classes/${classID}/handouts`, { token: teacherToken, body: form })
record('上传两页 PDF', uploaded.status === 201, `status=${uploaded.status}`)

let status = ''
for (let attempt = 0; attempt < 60; attempt++) {
  await new Promise(resolve => setTimeout(resolve, 2000))
  const docs = await call('GET', `/classes/${classID}/knowledge/documents`, { token: teacherToken })
  const doc = docs.json?.documents?.find(item => item.handout_id === uploaded.json?.id)
  status = doc?.status ?? ''
  if (['ready', 'failed', 'unsupported'].includes(status)) break
}
record('PDF 索引完成且 ready', status === 'ready', `status=${status}`)

const sources = await call('GET', `/classes/${classID}/quiz/sources`, { token: teacherToken })
const listed = sources.json?.items?.find(item => item.handout_id === uploaded.json?.id)
record('选材列表出现该 PDF', Boolean(listed), `items=${sources.json?.items?.length ?? 0}`)
record('选材含章节数', (listed?.max_ordinal ?? 0) >= 1, `max_ordinal=${listed?.max_ordinal}`)

console.log(JSON.stringify({ passed: results.filter(item => item.pass).length, total: results.length }))
process.exitCode = results.every(item => item.pass) ? 0 : 1
