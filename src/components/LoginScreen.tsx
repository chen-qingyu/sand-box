import { useState, type FormEvent } from 'react'
import { APP_NAME, APP_SUBTITLE, APP_VERSION_LABEL } from '../appMeta'
import { useAuthStore } from '../store/auth'
import './LoginScreen.css'

export function LoginScreen() {
  const login = useAuthStore((state) => state.login)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await login(username.trim(), password)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '登录失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login-screen">
      <div className="login-orbit" aria-hidden="true" />
      <section className="login-card" aria-labelledby="login-title">
        <p className="login-eyebrow mono">{APP_SUBTITLE}</p>
        <h1 id="login-title" className="login-title serif">
          {APP_NAME}
        </h1>
        <p className="login-version mono">{APP_VERSION_LABEL}</p>
        <form className="login-form" onSubmit={onSubmit}>
          <label className="login-field">
            <span>用户名</span>
            <input
              name="username"
              autoComplete="username"
              autoFocus
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="请输入值班账号"
              required
            />
          </label>
          <label className="login-field">
            <span>密码</span>
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="请输入密码"
              required
            />
          </label>
          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn--primary login-submit" type="submit" disabled={busy}>
            {busy ? '正在登录…' : '登录系统'}
          </button>
        </form>
        <div className="login-foot">
          <span className="prov-dot" />
          内网系统 · 演示数据与演示模型
        </div>
      </section>
    </main>
  )
}
