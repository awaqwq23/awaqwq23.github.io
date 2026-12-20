import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash, randomBytes, createPublicKey, verify } from 'node:crypto'

const auth = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temporary = resolve(auth, '.test-run', 'smoke-' + Date.now())
await mkdir(temporary, { recursive: true })
const upstreamToken = 'fake-github-identity-token'
let expectedUpstreamChallenge
const github = createServer(async (request, response) => {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const body = Buffer.concat(chunks).toString()
  response.setHeader('Content-Type', 'application/json')
  if (request.url === '/token') {
    const query = new URLSearchParams(body)
    assert.equal(query.get('client_secret'), 'fake-github-secret')
    assert.equal(createHash('sha256').update(query.get('code_verifier')).digest('base64url'), expectedUpstreamChallenge)
    return response.end(JSON.stringify({ access_token: upstreamToken, token_type: 'bearer', scope: 'read:user,user:email' }))
  }
  assert.equal(request.headers.authorization, 'Bearer ' + upstreamToken)
  if (request.url === '/user') return response.end(JSON.stringify({ id: 12345, login: 'test-user' }))
  if (request.url === '/user/emails') return response.end(JSON.stringify([{ email: 'verified@example.test', primary: true, verified: true }]))
  response.statusCode = 404; response.end('{}')
})
github.listen(0, '127.0.0.1'); await once(github, 'listening')
const provider = `http://127.0.0.1:${github.address().port}`
const probe = createServer().listen(0, '127.0.0.1'); await once(probe, 'listening')
const base = `http://127.0.0.1:${probe.address().port}`
await new Promise(resolve => probe.close(resolve))
const issuer = base + '/auth/'
const redirect = base + '/auth/demo/callback'
const confidentialSecret = 'fake-client-secret-at-least-thirty-two-bytes'
const registry = resolve(temporary, 'clients.json')
await writeFile(registry, JSON.stringify([
  { clientId: 'public-app', displayName: 'Public app', public: true, redirectUris: [redirect], postLogoutRedirectUris: [base + '/auth/demo/'], scopes: ['openid', 'profile'], allowRefreshTokens: false },
  { clientId: 'refresh-app', displayName: 'Refresh app', public: false, clientSecret: confidentialSecret, redirectUris: [redirect], postLogoutRedirectUris: [base + '/auth/demo/'], scopes: ['openid', 'profile', 'email', 'offline_access'], allowRefreshTokens: true },
]), { mode: 0o600 })
let child
let output = ''
async function start() {
  child = spawn('dotnet', ['bin/Release/net10.0/IdentityServer.dll'], {
    cwd: auth, env: {
      ...process.env, ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: base,
      Site__Origin: base, Auth__DataDirectory: resolve(temporary, 'state'), Auth__ClientsFile: registry,
      GitHub__ClientId: 'fake-github-id', GitHub__ClientSecret: 'fake-github-secret', GitHub__TestProvider: provider,
      Logging__LogLevel__Default: 'Warning', Logging__LogLevel__Microsoft: 'Warning',
    }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', chunk => { output = (output + chunk).slice(-7000) })
  child.stderr.on('data', chunk => { output = (output + chunk).slice(-7000) })
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetch(issuer + 'health')).ok) return } catch {}
    if (attempt > 150 || child.exitCode !== null) throw new Error('Identity server did not start: ' + output)
    await new Promise(resolve => setTimeout(resolve, 100))
  }
}
async function stop() {
  if (child && child.exitCode === null) { const exited = once(child, 'exit'); child.kill(); await exited }
}
function browser() {
  const cookies = new Map()
  return async (path, options = {}) => {
    const headers = new Headers(options.headers)
    headers.set('Cookie', [...cookies].map(([key, value]) => `${key}=${value}`).join('; '))
    const response = await fetch(path.startsWith('http') ? path : base + path, { ...options, headers, redirect: 'manual' })
    for (const cookie of response.headers.getSetCookie()) {
      assert(!cookie.includes(upstreamToken))
      const pair = cookie.split(';')[0]; const separator = pair.indexOf('=')
      const name = pair.slice(0, separator); const value = pair.slice(separator + 1)
      if (value) cookies.set(name, value); else cookies.delete(name)
    }
    return response
  }
}
function authorization(client = 'public-app', scopes = 'openid profile', extra = {}) {
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const state = randomBytes(16).toString('hex')
  const query = new URLSearchParams({ client_id: client, redirect_uri: redirect, response_type: 'code', scope: scopes,
    state, nonce: 'test-nonce', code_challenge: challenge, code_challenge_method: 'S256', ...extra })
  return { verifier, state, query, url: issuer + 'connect/authorize?' + query }
}
function consentForm(html, decision = 'allow') {
  const form = new URLSearchParams()
  for (const match of html.matchAll(/<input type=hidden name="([^"]+)" value="([^"]*)">/g)) {
    const decode = value => value.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#([0-9]+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    form.set(decode(match[1]), decode(match[2]))
  }
  assert(form.has('__RequestVerificationToken'))
  form.set('decision', decision)
  return form
}
async function token(parameters) {
  return fetch(issuer + 'connect/token', { method: 'POST', body: new URLSearchParams(parameters) })
}
const identity = accessToken => fetch(issuer + 'connect/userinfo', { headers: { Authorization: 'Bearer ' + accessToken } })
try {
  await start()
  const discovery = await (await fetch(issuer + '.well-known/openid-configuration')).json()
  assert.equal(discovery.issuer, issuer)
  assert.equal(discovery.authorization_endpoint, issuer + 'connect/authorize')
  assert.equal(discovery.token_endpoint, issuer + 'connect/token')
  assert.deepEqual(discovery.code_challenge_methods_supported, ['S256'])
  assert(!discovery.grant_types_supported.includes('password'))
  assert(!discovery.response_types_supported.includes('token'))
  const keys = await (await fetch(discovery.jwks_uri)).json()
  assert(keys.keys.length > 0 && keys.keys.every(key => !key.d && !key.p && !key.q))
  assert.equal((await fetch(issuer)).status, 200)
  assert.equal((await fetch(issuer + 'demo/')).status, 200)
  assert.equal((await fetch(issuer + 'assets/demo.js')).status, 200)
  const request = browser()
  const invalidRedirect = authorization('public-app', 'openid', { redirect_uri: 'https://attacker.test/callback' })
  const badRedirect = await request(invalidRedirect.url)
  assert(badRedirect.status >= 400 && !badRedirect.headers.get('location'))
  const missingPkce = authorization(); missingPkce.query.delete('code_challenge'); missingPkce.query.delete('code_challenge_method')
  const pkceError = await request(issuer + 'connect/authorize?' + missingPkce.query)
  assert(pkceError.status >= 400 || new URL(pkceError.headers.get('location')).searchParams.has('error'))
  const silent = authorization('public-app', 'openid', { prompt: 'none' })
  const silentResponse = await request(silent.url)
  assert.equal(new URL(silentResponse.headers.get('location')).searchParams.get('error'), 'login_required')
  const flow = authorization()
  const upstream = await request(flow.url)
  assert.equal(upstream.status, 302)
  const loginPageUrl = upstream.headers.get('location')
  assert(loginPageUrl.startsWith('/auth/login?returnUrl='))
  assert.equal((await request(loginPageUrl)).status, 200)
  const githubStart = await request('/auth/login/github?' + new URL(loginPageUrl, base).searchParams)
  const githubUrl = new URL(githubStart.headers.get('location'))
  assert.equal(githubUrl.origin, provider)
  assert.equal(githubUrl.searchParams.get('redirect_uri'), issuer + 'signin-github')
  assert(!githubUrl.searchParams.get('scope').includes('public_repo'))
  expectedUpstreamChallenge = githubUrl.searchParams.get('code_challenge')
  const callback = await request('/auth/signin-github?code=fake-code&state=' + encodeURIComponent(githubUrl.searchParams.get('state')))
  assert.equal(callback.status, 302)
  assert(callback.headers.get('location').startsWith('/auth/connect/authorize'))
  const consent = await request(callback.headers.get('location'))
  assert.equal(consent.status, 200)
  const form = consentForm(await consent.text())
  const forged = new URLSearchParams(form); forged.set('__RequestVerificationToken', 'forged')
  assert.equal((await request('/auth/connect/authorize', { method: 'POST', body: forged })).status, 400)
  const approved = await request('/auth/connect/authorize', { method: 'POST', body: form })
  assert.equal(approved.status, 302)
  const approvedQuery = new URL(approved.headers.get('location')).searchParams
  assert.equal(approvedQuery.get('state'), flow.state)
  assert(approvedQuery.has('code'))
  const exchange = await token({ grant_type: 'authorization_code', client_id: 'public-app', code: approvedQuery.get('code'), redirect_uri: redirect, code_verifier: flow.verifier })
  assert.equal(exchange.status, 200)
  const tokens = await exchange.json()
  assert(tokens.id_token && tokens.access_token && !tokens.refresh_token)
  const [header, payload, signature] = tokens.id_token.split('.')
  const metadata = JSON.parse(Buffer.from(header, 'base64url'))
  const claims = JSON.parse(Buffer.from(payload, 'base64url'))
  assert.equal(claims.iss, issuer); assert.equal(claims.aud, 'public-app'); assert.equal(claims.sub, 'github:12345'); assert.equal(claims.nonce, 'test-nonce')
  assert(!claims.email && !claims.email_verified)
  assert.equal(metadata.alg, 'RS256')
  assert(verify('RSA-SHA256', Buffer.from(header + '.' + payload), createPublicKey({ key: keys.keys.find(key => key.kid === metadata.kid), format: 'jwk' }), Buffer.from(signature, 'base64url')))
  const profile = await identity(tokens.access_token); assert.equal(profile.status, 200)
  const user = await profile.json(); assert.equal(user.preferred_username, 'test-user'); assert(!user.email)
  assert.equal((await token({ grant_type: 'authorization_code', client_id: 'public-app', code: approvedQuery.get('code'), redirect_uri: redirect, code_verifier: flow.verifier })).status, 400)
  const wrongPkce = authorization(); const wrongResponse = await request(wrongPkce.url)
  const wrongCode = new URL(wrongResponse.headers.get('location')).searchParams.get('code')
  assert.equal((await token({ grant_type: 'authorization_code', client_id: 'public-app', code: wrongCode, redirect_uri: redirect, code_verifier: randomBytes(32).toString('base64url') })).status, 400)
  const unknownScope = authorization('public-app', 'openid email')
  const deniedScope = await request(unknownScope.url)
  assert(deniedScope.status >= 400 || new URL(deniedScope.headers.get('location')).searchParams.has('error'))
  const refreshFlow = authorization('refresh-app', 'openid profile email offline_access')
  const refreshConsent = await request(refreshFlow.url)
  assert.equal(refreshConsent.status, 200)
  const refreshForm = consentForm(await refreshConsent.text())
  const refreshApproved = await request('/auth/connect/authorize', { method: 'POST', body: refreshForm })
  const refreshCode = new URL(refreshApproved.headers.get('location')).searchParams.get('code')
  const refreshExchange = await token({ grant_type: 'authorization_code', client_id: 'refresh-app', client_secret: confidentialSecret, code: refreshCode, redirect_uri: redirect, code_verifier: refreshFlow.verifier })
  assert.equal(refreshExchange.status, 200)
  const refreshTokens = await refreshExchange.json(); assert(refreshTokens.refresh_token)
  assert.equal((await (await identity(refreshTokens.access_token)).json()).email, 'verified@example.test')
  assert.equal((await token({ grant_type: 'refresh_token', client_id: 'refresh-app', client_secret: 'wrong', refresh_token: refreshTokens.refresh_token })).status, 401)
  await stop(); await start()
  const afterRestart = await token({ grant_type: 'refresh_token', client_id: 'refresh-app', client_secret: confidentialSecret, refresh_token: refreshTokens.refresh_token })
  assert.equal(afterRestart.status, 200)
  const rotated = await afterRestart.json(); assert(rotated.refresh_token && rotated.refresh_token !== refreshTokens.refresh_token)
  assert.equal((await token({ grant_type: 'refresh_token', client_id: 'public-app', refresh_token: rotated.refresh_token })).status, 400)
  assert.equal((await fetch(issuer + 'connect/revoke', { method: 'POST', body: new URLSearchParams({ client_id: 'refresh-app', client_secret: confidentialSecret, token: rotated.access_token }) })).status, 200)
  assert.equal((await identity(rotated.access_token)).status, 401)
  const endSession = await request(issuer + 'connect/logout?client_id=public-app&post_logout_redirect_uri=' + encodeURIComponent(base + '/auth/demo/') + '&id_token_hint=' + encodeURIComponent(tokens.id_token))
  assert.equal(endSession.status, 200)
  const logout = consentForm(await endSession.text()); logout.delete('decision')
  assert.equal((await request('/auth/connect/logout', { method: 'POST', body: logout })).status, 302)
  const afterLogout = await request(authorization('public-app', 'openid', { prompt: 'none' }).url)
  assert.equal(new URL(afterLogout.headers.get('location')).searchParams.get('error'), 'login_required')
  assert(!output.includes(upstreamToken) && !output.includes(confidentialSecret))
  console.log('PASS: discovery/JWKS, upstream GitHub PKCE, consent/CSRF, exact redirects, S256 requirement, signed ID token, scope privacy, code replay/PKCE rejection, refresh persistence/client binding, revocation and logout')
} finally { await stop(); await new Promise(resolve => github.close(resolve)) }
