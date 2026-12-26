import type { IncomingMessage } from 'node:http'

/**
 * Authentication boundary for the API.
 *
 * The current intranet deployment is anonymous, but every protected route
 * already receives an explicit Principal. To add SSO / session cookies /
 * reverse-proxy identity later, replace the AuthProvider passed to
 * createSandboxServer(); routes and permission checks do not need to change.
 */
export interface Principal {
  id: string
  displayName: string
  permissions: readonly string[]
}

export interface AuthProvider {
  authenticate(request: IncomingMessage): Promise<Principal | null> | Principal | null
}

export const ANONYMOUS_INTRANET_PRINCIPAL: Principal = Object.freeze({
  id: 'anonymous',
  displayName: '内网访客',
  permissions: ['missions:read'],
})

/** Default until the intranet identity provider is wired in. */
export const intranetAnonymousAuth: AuthProvider = {
  authenticate: () => ANONYMOUS_INTRANET_PRINCIPAL,
}
