export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

interface ApiErrorBody {
  error?: { code?: string; message?: string; requestId?: string }
}

/** Same-origin JSON client. Cookies ride along for the future SSO/session layer. */
export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError(0, 'NETWORK_ERROR', '无法连接内网服务端，请确认服务已启动')
  }
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    // A non-JSON response (proxy error page, empty 502) is reported below.
  }
  if (!response.ok) {
    const failure = (body ?? {}) as ApiErrorBody
    throw new ApiError(
      response.status,
      failure.error?.code ?? 'HTTP_ERROR',
      failure.error?.message ?? `请求失败（HTTP ${response.status}）`,
      failure.error?.requestId,
    )
  }
  return body as T
}
