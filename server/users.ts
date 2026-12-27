import { randomUUID } from 'node:crypto'
import { hashPassword, normalizeRoles, passwordPolicyError, type Role } from './auth-core'
import type { DbTx } from './db/client'
import { HttpError } from './errors'

export interface UserView {
  id: string
  username: string
  displayName: string
  roles: Role[]
  status: 'active' | 'disabled'
  mustChangePassword: boolean
  createdAt: string
  lastLoginAt: string | null
}

interface UserRow {
  id: string
  username: string
  display_name: string
  status: 'active' | 'disabled'
  must_change_password: boolean
  created_at: Date | string
  last_login_at: Date | string | null
  roles: string[] | null
}

function iso(value: Date | string | null): string | null {
  if (value === null) return null
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toView(row: UserRow): UserView {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    roles: normalizeRoles(row.roles ?? []),
    status: row.status,
    mustChangePassword: row.must_change_password,
    createdAt: iso(row.created_at)!,
    lastLoginAt: iso(row.last_login_at),
  }
}

const SELECT_USERS = `
  select u.id, u.username, u.display_name, u.status, u.must_change_password,
         u.created_at, u.last_login_at,
         coalesce(array_agg(ur.role) filter (where ur.role is not null), '{}') as roles
  from users u
  left join user_roles ur on ur.user_id = u.id
`

export async function listUsers(tx: DbTx): Promise<UserView[]> {
  const result = await tx.query<UserRow>(`${SELECT_USERS} group by u.id order by u.created_at asc`)
  return result.rows.map(toView)
}

export async function getUserById(tx: DbTx, id: string): Promise<UserView | null> {
  const result = await tx.query<UserRow>(`${SELECT_USERS} where u.id = $1 group by u.id`, [id])
  return result.rows[0] ? toView(result.rows[0]) : null
}

export interface CreateUserInput {
  username: string
  displayName: string
  password: string
  roles: string[]
}

export async function createUserRecord(tx: DbTx, input: CreateUserInput): Promise<UserView> {
  const username = input.username.trim().toLowerCase()
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) {
    throw new HttpError(400, 'INVALID_USERNAME', '用户名需为 3–32 位小写字母、数字、点、下划线或连字符')
  }
  const displayName = input.displayName.trim()
  if (!displayName) throw new HttpError(400, 'INVALID_DISPLAY_NAME', '显示名不能为空')
  const roles = normalizeRoles(input.roles)
  if (!roles.length) throw new HttpError(400, 'INVALID_ROLES', '至少分配一个角色')
  const policy = passwordPolicyError(input.password)
  if (policy) throw new HttpError(400, 'WEAK_PASSWORD', policy)
  const existing = await tx.query('select 1 from users where username = $1', [username])
  if (existing.rows.length) throw new HttpError(409, 'USERNAME_TAKEN', '用户名已存在')
  const id = randomUUID()
  await tx.query(
    'insert into users (id, username, display_name, password_hash, must_change_password) values ($1,$2,$3,$4,false)',
    [id, username, displayName, hashPassword(input.password)],
  )
  for (const role of roles) {
    await tx.query('insert into user_roles (user_id, role) values ($1,$2)', [id, role])
  }
  return (await getUserById(tx, id))!
}

export interface UpdateUserInput {
  displayName?: string
  roles?: string[]
  status?: 'active' | 'disabled'
  password?: string
}

export async function updateUserRecord(tx: DbTx, id: string, input: UpdateUserInput): Promise<UserView> {
  const existing = await getUserById(tx, id)
  if (!existing) throw new HttpError(404, 'USER_NOT_FOUND', '用户不存在')
  if (input.displayName !== undefined) {
    const displayName = input.displayName.trim()
    if (!displayName) throw new HttpError(400, 'INVALID_DISPLAY_NAME', '显示名不能为空')
    await tx.query('update users set display_name = $2, updated_at = now() where id = $1', [id, displayName])
  }
  if (input.roles !== undefined) {
    const roles = normalizeRoles(input.roles)
    if (!roles.length) throw new HttpError(400, 'INVALID_ROLES', '至少分配一个角色')
    await tx.query('delete from user_roles where user_id = $1', [id])
    for (const role of roles) await tx.query('insert into user_roles (user_id, role) values ($1,$2)', [id, role])
  }
  if (input.status !== undefined) {
    if (input.status === 'disabled' && existing.roles.includes('sys_admin')) {
      const others = await tx.query<{ count: string }>(
        `select count(*)::text as count from users u join user_roles r on r.user_id = u.id
         where r.role = 'sys_admin' and u.status = 'active' and u.id <> $1`,
        [id],
      )
      if (Number(others.rows[0]?.count ?? '0') === 0) {
        throw new HttpError(409, 'LAST_ADMIN', '不能禁用最后一个可用的系统管理员')
      }
    }
    await tx.query('update users set status = $2, updated_at = now() where id = $1', [id, input.status])
  }
  if (input.password !== undefined) {
    const policy = passwordPolicyError(input.password)
    if (policy) throw new HttpError(400, 'WEAK_PASSWORD', policy)
    await tx.query('update users set password_hash = $2, updated_at = now() where id = $1', [id, hashPassword(input.password)])
  }
  if (input.status === 'disabled' || input.password !== undefined || input.roles !== undefined) {
    await tx.query('delete from sessions where user_id = $1', [id])
  }
  return (await getUserById(tx, id))!
}
