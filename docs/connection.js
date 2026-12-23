/* This is the project's public browser credential. All access is checked in PostgreSQL. */
const project = 'https://hcpyqzbthdvzqqlzccto.supabase.co'
export const site = 'https://bcradb.trokic.tech/'
const localOrigins = new Set(['http://localhost:3000','http://127.0.0.1:3000'])
const publishable = 'sb_publishable_PyF__KjOP_PLr6N4FtbkeA_VG8Le3M9'
let session = null
let refresh = null
let invitation = null

function describe(status, error) {
  if (error.error_code === 'over_email_send_rate_limit') return 'Please wait before requesting another verification link.'
  if (error.error_code === 'email_address_not_authorized') return 'Verification email is unavailable for this address. Contact your site owner.'
  if (status === 429) return 'Too many attempts. Wait a few minutes and try again.'
  if (error.code === 'PT400' && typeof error.message==='string') return error.message
  if (error.code === 'PT409') return 'This information changed. Reload and review it before trying again.'
  if (error.code === 'PT422') return 'This organization already has an admin or a pending admin invitation. Reopen People to review it.'
  if (error.code === '23505') return 'An organization with that name already exists. Check archived organizations, too.'
  if (error.code === '42501') return 'Access is unavailable. Check your email verification and assigned role.'
  if (error.code === '22023' || error.code === '23514') return 'Review the details and try again.'
  if (error.error_code === 'email_not_confirmed') return 'Verify your email address before signing in.'
  if (error.error_code === 'invalid_credentials') return 'Check your email address and password.'
  if (error.error_code === 'weak_password') return 'Please choose a stronger password.'
  if (status === 401 || status === 403) return 'Your session has ended. Please sign in again.'
  return 'The server could not complete the request. Refresh to check the current status.'
}

async function post(path, body, token, method='POST') {
  let response
  try {
    response = await fetch(project + path, {
      method, headers: {apikey: publishable, 'Content-Type': 'application/json',
        ...(token ? {Authorization: 'Bearer ' + token} : {})},
      cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      body: JSON.stringify(body), signal: AbortSignal.timeout(['/dm_import_legacy','/dm_rollover'].some(s=>path.endsWith(s)) ? 90000 : 20000)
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

async function authenticated(path, body) {
  if (!session) throw Error('Please sign in again.')
  if (session.until < Date.now() + 45000) {
    if (!refresh) refresh = renew(session).finally(() => {refresh = null})
    await refresh
  }
  const active = session
  if (!active) throw Error('Please sign in again.')
  const data = await post(path, body, active.access)
  if (active !== session) throw Error('Your session has changed.')
  return data
}
export async function call(action, params = {}) {
  return authenticated('/rest/v1/rpc/dm_request', {p_action:action, p_payload:params})
}
export async function records(action,params) {
  return authenticated('/rest/v1/rpc/dm_records', {p_action:action, p_payload:params})
}
export async function directoryRecords(action,params) {
  return authenticated('/rest/v1/rpc/dm_directory',{p_action:action,p_payload:params})
}
export async function rollover(params) {
  return authenticated('/rest/v1/rpc/dm_rollover',{p_payload:params})
}
export async function assignCities(params) {
  return authenticated('/rest/v1/rpc/dm_assign_cities',{p_payload:params})
}
export async function reviewLegacy(org_id) {
  return authenticated('/rest/v1/rpc/dm_legacy_review',{p_org_id:org_id})
}
export async function importLegacy(org_id,data,dryRun=true) {
  return authenticated('/rest/v1/rpc/dm_import_legacy',{p_org_id:org_id,p_data:data,p_dry_run:dryRun})
}
export async function sendInvite(org_id,email,role) {
  return authenticated('/functions/v1/bcra-invite', {org_id,email,role,confirm:true})
}

export async function logout() {
  const previous = session || invitation
  session = null
  invitation = null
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
  if (invitation) throw Error('Return to sign in first.')
  return enter(await post('/auth/v1/token?grant_type=password', {email, password}))
}

const unavailable = 'This invitation is invalid or expired. Ask your administrator for a new invitation.'
async function checkInvite(access) {
  let valid
  try {valid = await post('/rest/v1/rpc/dm_invitation_check', {}, access)}
  catch {throw Error(unavailable)}
  if (typeof valid?.email !== 'string' || !valid.email) throw Error(unavailable)
  return valid.email
}

/* The link can set a first password only. The ordinary login and organization
   access checks still run after the recipient signs in with that password. */
export async function finishInvite(password) {
  const current = invitation
  if (!current) throw Error(unavailable)
  if (typeof password !== 'string' || password.length < 15 || password.length > 128)
    throw Error('Use 15 to 128 characters.')
  const email = await checkInvite(current.access)
  if (current !== invitation || current.email !== email) throw Error(unavailable)
  await post('/auth/v1/user', {password}, current.access, 'PUT')
  await logout().catch(()=>{})
}

/* Strip Auth callbacks before any network request. Never use an email,
   organization, or permission supplied by the link. */
export async function resume() {
  const fragment = new URLSearchParams(location.hash.slice(1))
  const query = new URLSearchParams(location.search)
  if (location.hash || location.search) history.replaceState(null,'',location.pathname)
  if ([fragment,query].some(params => params.has('error') || params.has('error_code') || params.has('error_description')))
    throw Error(unavailable)
  if (fragment.get('type') === 'invite') {
    const access = fragment.get('access_token')
    if (!access || session || invitation ||
        (location.origin !== new URL(site).origin && !localOrigins.has(location.origin)))
      throw Error(unavailable)
    const email = await checkInvite(access)
    invitation = {access,email}
    return {invite:true,email}
  }
  if (fragment.has('access_token') || query.has('code')) {
    const status = document.getElementById('login-message')
    status.className = 'status'
    status.textContent = 'Verification link opened. Sign in with your email and password.'
  }
  return null
}
