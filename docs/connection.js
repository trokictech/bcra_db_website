/* This is the project's public browser credential. All access is checked in PostgreSQL. */
const project = 'https://hcpyqzbthdvzqqlzccto.supabase.co'
export const site = 'https://bcradb.trokic.tech/'
const localOrigins = new Set(['http://localhost:3000','http://127.0.0.1:3000'])
const publishable = 'sb_publishable_PyF__KjOP_PLr6N4FtbkeA_VG8Le3M9'
let session = null
let refresh = null

function describe(status, error) {
  if (error.error_code === 'over_email_send_rate_limit') return 'Please wait before requesting another verification link.'
  if (error.error_code === 'email_address_not_authorized') return 'Verification email is unavailable for this address. Contact your site owner.'
  if (status === 429) return 'Too many attempts. Wait a few minutes and try again.'
  if (error.code === 'PT409') return 'This information changed. Reload and review it before trying again.'
  if (error.code === '23505') return 'An organization with that name already exists. Check archived organizations, too.'
  if (error.code === '42501') return 'Access is unavailable. Check your email verification and assigned role.'
  if (error.code === '22023' || error.code === '23514') return 'Review the details and try again.'
  if (error.error_code === 'email_not_confirmed') return 'Verify your email address before signing in.'
  if (error.error_code === 'invalid_credentials') return 'Check your email address and password.'
  if (error.error_code === 'weak_password') return 'Please choose a stronger password.'
  if (status === 401 || status === 403) return 'Your session has ended. Please sign in again.'
  return 'The server could not complete the request. Refresh to check the current status.'
}

async function post(path, body, token) {
  let response
  try {
    response = await fetch(project + path, {
      method: 'POST', headers: {apikey: publishable, 'Content-Type': 'application/json',
        ...(token ? {Authorization: 'Bearer ' + token} : {})},
      cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      body: JSON.stringify(body), signal: AbortSignal.timeout(20000)
    })
  } catch {
    throw Error('Could not reach the server. Check your connection and refresh to verify any changes.')
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) throw Error(describe(response.status, data || {}))
  if (response.status !== 204 && data == null) throw Error('The server returned an unexpected response.')
  return data
}

function parseSession(data) {
  if (!data?.access_token || !data.refresh_token || !Number.isFinite(data.expires_in))
    throw Error('Please sign in again.')
  return {access: data.access_token, refresh: data.refresh_token, until: Date.now() + data.expires_in * 1000}
}
async function renew(previous) {
  const next = await post('/auth/v1/token?grant_type=refresh_token', {refresh_token: previous.refresh})
  if (session !== previous) throw Error('Please sign in again.')
  session = parseSession(next)
}

export async function call(action, params = {}) {
  if (!session) throw Error('Please sign in again.')
  if (session.until < Date.now() + 45000) {
    if (!refresh) refresh = renew(session).finally(() => {refresh = null})
    await refresh
  }
  const active = session
  if (!active) throw Error('Please sign in again.')
  const data = await post('/rest/v1/rpc/dm_request', {p_action:action, p_payload:params}, active.access)
  if (active !== session) throw Error('Your session has changed.')
  return data
}

export async function logout() {
  const previous = session
  session = null
  if (previous) await post('/auth/v1/logout?scope=local', {}, previous.access)
}
async function enter(data) {
  session = parseSession(data)
  try {return await call('directory')}
  catch (error) {
    await logout().catch(() => {})
    throw error
  }
}
export async function login(email, password) {
  return enter(await post('/auth/v1/token?grant_type=password', {email, password}))
}
export async function activate(email, password) {
  if (password.length < 15 || password.length > 128) throw Error('Use 15 to 128 characters.')
  const target = encodeURIComponent(localOrigins.has(location.origin) ? location.origin + '/' : site)
  const data = await post('/auth/v1/signup?redirect_to=' + target, {email, password})
  if (data.access_token) return enter(data)
  return null
}

/* No browser storage for account tokens. A verification link confirms the
   address. A separate password sign-in is required to claim any role. */
export async function resume() {
  const fragment = new URLSearchParams(location.hash.slice(1))
  const query = new URLSearchParams(location.search)
  if (location.hash || location.search) history.replaceState(null,'',location.pathname)
  if ([fragment,query].some(params => params.has('error') || params.has('error_code') || params.has('error_description')))
    throw Error('This verification link is invalid or expired. Please try activating again.')
  if (fragment.has('access_token') || query.has('code')) {
    const status = document.getElementById('login-message')
    status.className = 'status'
    status.textContent = 'Verification link opened. Sign in with your email and password.'
  }
  return null
}
