import { useEffect, useState } from 'react'
import { api, ApiError, type User } from '../../api/client'
import { Empty, Failure, Loading } from '../../components/States'

// 管理员控制台：教师账号的查看与创建。管理员没有班级，登录后直接进这里。
export function AdminPage() {
  const [teachers, setTeachers] = useState<User[] | null>(null)
  const [error, setError] = useState<{ message: string; requestID: string } | null>(null)
  const [username, setUsername] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  const load = async () => {
    setTeachers(null)
    setError(null)
    try {
      setTeachers(await api.adminTeachers())
    } catch (cause) {
      setError(cause instanceof ApiError
        ? { message: cause.message, requestID: cause.requestID }
        : { message: '网络不可达，请重试', requestID: '' })
    }
  }

  useEffect(() => { void load() }, [])

  const create = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setNotice('')
    try {
      const teacher = await api.createTeacher(username.trim(), name.trim(), password)
      setTeachers(previous => [teacher, ...(previous ?? [])])
      setUsername('')
      setName('')
      setPassword('')
      setNotice(`已创建教师账号「${teacher.name}」，请把账号密码交给老师本人。`)
    } catch (cause) {
      setError(cause instanceof ApiError
        ? { message: cause.message, requestID: cause.requestID }
        : { message: '网络不可达，请重试', requestID: '' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="admin" aria-label="教师管理">
      <header className="admin-head">
        <div>
          <h1>教师管理</h1>
          <p className="meta">创建教师账号；教师登录后可创建班级、上传讲义。</p>
        </div>
      </header>

      <form className="inline-form admin-form" onSubmit={create}>
        <label>账号
          <input value={username} autoComplete="off" minLength={3} maxLength={32} required
            onChange={event => setUsername(event.target.value)} />
        </label>
        <label>姓名
          <input value={name} maxLength={32} required onChange={event => setName(event.target.value)} />
        </label>
        <label>初始密码
          <input type="password" value={password} autoComplete="new-password" minLength={8} maxLength={72} required
            onChange={event => setPassword(event.target.value)} />
        </label>
        <button className="primary" type="submit" disabled={busy}>{busy ? '创建中…' : '创建教师'}</button>
      </form>

      {notice && <p className="meta" role="status">{notice}</p>}
      {error && <Failure message={error.message} requestID={error.requestID} />}

      {teachers === null
        ? (!error && <Loading label="正在加载教师账号…" />)
        : teachers.length === 0
          ? <Empty>还没有教师账号。用上面的表单创建第一个。</Empty>
          : (
            <table className="admin-table">
              <thead><tr><th>姓名</th><th>账号</th><th>角色</th></tr></thead>
              <tbody>
                {teachers.map(teacher => (
                  <tr key={teacher.id}>
                    <td>{teacher.name}</td>
                    <td><code>{teacher.username}</code></td>
                    <td>教师</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
    </section>
  )
}
