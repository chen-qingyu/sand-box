import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto'

export const ROLES = ['viewer', 'operator', 'data_admin', 'sys_admin'] as const
export type Role = (typeof ROLES)[number]

export const PERMISSIONS = {
  missionsRead: 'missions:read',
  reportsCreate: 'reports:create',
  reportsRead: 'reports:read',
  missionsDraft: 'missions:draft',
  missionsApprove: 'missions:approve',
  missionsPublish: 'missions:publish',
  missionsRetire: 'missions:retire',
  usersManage: 'users:manage',
  systemManage: 'system:manage',
  auditRead: 'audit:read',
} as const

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS]

const READ: Permission[] = [PERMISSIONS.missionsRead, PERMISSIONS.reportsRead]

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  viewer: READ,
  operator: [...READ, PERMISSIONS.reportsCreate],
  data_admin: [
    ...READ,
    PERMISSIONS.reportsCreate,
    PERMISSIONS.missionsDraft,
    PERMISSIONS.missionsApprove,
    PERMISSIONS.missionsPublish,
    PERMISSIONS.missionsRetire,
  ],
  sys_admin: [
    ...READ,
    PERMISSIONS.reportsCreate,
    PERMISSIONS.usersManage,
    PERMISSIONS.systemManage,
    PERMISSIONS.auditRead,
  ],
}

export type AuthMode = 'local' | 'proxy' | 'dev-anonymous'

export interface Principal {
  id: string
  username: string
  displayName: string
  roles: Role[]
  permissions: string[]
  authMode: AuthMode
  csrfToken?: string
  sessionToken?: string
}

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value)
}

export function normalizeRoles(values: readonly string[]): Role[] {
  return [...new Set(values.filter(isRole))]
}

export function permissionsForRoles(roles: readonly Role[]): string[] {
  return [...new Set(roles.flatMap((role) => ROLE_PERMISSIONS[role]))]
}

export function hasPermission(principal: Pick<Principal, 'permissions'> | null, permission: string): boolean {
  return Boolean(principal?.permissions.includes(permission))
}

const SCRYPT_KEYLEN = 64

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex')
  return `scrypt$${salt}$${hash}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, expected] = stored.split('$')
  if (scheme !== 'scrypt' || !salt || !expected) return false
  try {
    const actual = scryptSync(password, salt, SCRYPT_KEYLEN)
    const expectedBuf = Buffer.from(expected, 'hex')
    return actual.length === expectedBuf.length && timingSafeEqual(actual, expectedBuf)
  } catch {
    return false
  }
}

export function passwordPolicyError(password: string): string | null {
  if (password.length < 10) return '密码至少 10 位'
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return '密码需同时包含字母和数字'
  return null
}

export function newToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}
