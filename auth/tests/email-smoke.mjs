import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash, randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

const auth = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temporary = resolve(auth, '.test-run', 'email-' + Date.now())
await mkdir(temporary, { recursive: true })
const messages = []
let failDelivery = false
const smtp = createServer(socket => {
  socket.setEncoding('utf8'); socket.write('220 localhost test SMTP\r\n')
  let buffer = '', data = false, recipient = '', message = ''
  socket.on('data', chunk => {
    buffer += chunk
    while (buffer.includes('\r\n')) {
      const boundary = buffer.indexOf('\r\n'); const line = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2)
      if (data) {
        if (line !== '.') { message += line.replace(/^\.\./, '.') + '\r\n'; continue }
        messages.push({ recipient, text: message }); data = false; message = ''; socket.write('250 accepted\r\n'); continue
      }
      if (/^EHLO /i.test(line)) socket.write('250-localhost\r\n250 AUTH PLAIN\r\n')
      else if (/^AUTH PLAIN /i.test(line)) {
        const credentials = Buffer.from(line.slice(11), 'base64').toString().split('\0')
        assert.equal(credentials[1], 'sender@example.test'); assert.equal(credentials[2], 'fake-smtp-secret')
        socket.write('235 authenticated\r\n')
      } else if (/^MAIL FROM:/i.test(line)) socket.write('250 sender ok\r\n')
      else if (/^RCPT TO:/i.test(line)) {
        recipient = line.match(/<([^>]+)>/)[1]
        socket.write(failDelivery ? '550 test rejection\r\n' : '250 recipient ok\r\n')
      } else if (line === 'DATA') { data = true; socket.write('354 send data\r\n') }
      else if (line === 'QUIT') socket.end('221 bye\r\n')
      else if (line === 'RSET') socket.write('250 reset\r\n')
      else socket.write('500 unsupported test command\r\n')
    }
  })
})
smtp.listen(0, '127.0.0.1'); await once(smtp, 'listening')
const probe = createServer().listen(0, '127.0.0.1'); await once(probe, 'listening')
const base = `http://127.0.0.1:${probe.address().port}`
await new Promise(resolve => probe.close(resolve))
const issuer = base + '/auth/'
const redirect = base + '/auth/demo/callback'
const registry = resolve(temporary, 'clients.json')
const dbPath = resolve(temporary, 'state/auth.db')
await writeFile(registry, JSON.stringify([{ clientId: 'email-app', displayName: 'Email test', public: true, redirectUris: [redirect], scopes: ['openid', 'profile', 'email'] }]), { mode: 0o600 })
let child, output = '', ip = 10
async function start() {
  child = spawn('dotnet', ['bin/Release/net10.0/IdentityServer.dll'], { cwd: auth, env: {
    ...process.env, ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: base,
    Site__Origin: base, Auth__DataDirectory: resolve(temporary, 'state'), Auth__ClientsFile: registry,
    Mail__Username: 'sender@example.test', Mail__AuthorizationCode: 'fake-smtp-secret', Mail__TestSmtpPort: String(smtp.address().port),
    GitHub__ClientId: '', GitHub__ClientSecret: '', Logging__LogLevel__Default: 'Warning', Logging__LogLevel__Microsoft: 'Warning',
  }, stdio: ['ignore', 'pipe', 'pipe'] })
  child.stdout.on('data', chunk => { output = (output + chunk).slice(-7000) })
  child.stderr.on('data', chunk => { output = (output + chunk).slice(-7000) })
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetch(issuer + 'health')).ok) return } catch {}
    if (attempt > 150 || child.exitCode !== null) throw new Error('Email server did not start: ' + output)
    await new Promise(resolve => setTimeout(resolve, 100))
  }
}
async function stop() { if (child?.exitCode === null) { const exited = once(child, 'exit'); child.kill(); await exited } }
function database(action) { const db = new DatabaseSync(dbPath); try { return action(db) } finally { db.close() } }
function browser() {
  const cookies = new Map(), address = `192.0.2.${ip++}`
  return async (url, options = {}) => {
    const headers = new Headers(options.headers)
    headers.set('Cookie', [...cookies].map(([key, value]) => `${key}=${value}`).join('; '))
    headers.set('X-Forwarded-For', address)
    const response = await fetch(url.startsWith('http') ? url : base + url, { ...options, headers, redirect: 'manual' })
    for (const cookie of response.headers.getSetCookie()) {
      assert(!cookie.includes('fake-smtp-secret'))
      const pair = cookie.split(';')[0], equals = pair.indexOf('=')
      if (pair.slice(equals + 1)) cookies.set(pair.slice(0, equals), pair.slice(equals + 1)); else cookies.delete(pair.slice(0, equals))
    }
    return response
  }
}
function form(html, action) {
  const decode = value => value.replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16))).replace(/&amp;/g, '&').replace(/&quot;/g, '"')
  const section = action ? html.slice(html.indexOf(`action=${action}`)).split('</form>')[0] : html
  const result = new URLSearchParams()
  for (const field of section.matchAll(/<input type=hidden name="([^"]+)" value="([^"]*)">/g)) result.set(decode(field[1]), decode(field[2]))
  assert(result.has('__RequestVerificationToken')); return result
}
async function send(request, email, returnUrl = '/auth/') {
  const page = await request('/auth/login?' + new URLSearchParams({ returnUrl }))
  assert.equal(page.status, 200)
  const data = form(await page.text(), '/auth/login/email/send'); data.set('email', email)
  return request('/auth/login/email/send', { method: 'POST', body: data })
}
function receivedCode(email) {
  const raw = messages.findLast(item => item.recipient === email).text
  let body = raw.split('\r\n\r\n').slice(1).join('\r\n\r\n')
  if (/Content-Transfer-Encoding: base64/i.test(raw)) body = Buffer.from(body.replace(/\s/g, ''), 'base64').toString()
  else body = body.replace(/=\r\n/g, '').replace(/=([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
  return body.match(/\b[0-9]{6}\b/)[0]
}
async function verify(request, fields, code) { const data = new URLSearchParams(fields); data.set('code', code); return request('/auth/login/email/verify', { method: 'POST', body: data }) }
try {
  await start()
  assert.equal((await (await fetch(issuer + 'health')).json()).mailConfigured, true)
  const main = browser()
  assert.equal((await main('/auth/login?returnUrl=https://attacker.test/')).status, 400)
  const initial = form(await (await main('/auth/login')).text(), '/auth/login/email/send'); initial.set('email', 'user@example.test')
  initial.set('__RequestVerificationToken', 'forged')
  assert.equal((await main('/auth/login/email/send', { method: 'POST', body: initial })).status, 400)
  assert.equal(messages.length, 0)
  assert.equal((await send(browser(), 'bad\r\nBcc: victim@example.test')).status, 400)
  const verifier = randomBytes(32).toString('base64url')
  const query = new URLSearchParams({ client_id: 'email-app', redirect_uri: redirect, response_type: 'code', scope: 'openid profile email', state: 'email-state', nonce: 'email-nonce', code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' })
  const returnUrl = '/auth/connect/authorize?' + query
  const sent = await send(main, 'USER@EXAMPLE.TEST', returnUrl); assert.equal(sent.status, 200)
  const fields = form(await sent.text(), '/auth/login/email/verify'), code = receivedCode('user@example.test')
  const stored = database(db => db.prepare('SELECT * FROM EmailChallenges WHERE Email=?').get('user@example.test'))
  assert.notEqual(stored.CodeHash, code); assert(!stored.CodeHash.includes(code)); assert.equal(stored.Used, 0)
  assert.equal((await send(main, 'user@example.test')).status, 429); assert.equal(messages.length, 1)
  const forged = new URLSearchParams(fields); forged.set('__RequestVerificationToken', 'forged')
  assert.equal((await verify(main, forged, code)).status, 400)
  assert.equal((await verify(main, fields, String((Number(code) + 1) % 1000000).padStart(6, '0'))).status, 400)
  await stop(); await start()
  const verified = await verify(main, fields, code); assert.equal(verified.status, 302); assert.equal(verified.headers.get('location'), returnUrl)
  assert.equal((await verify(main, fields, code)).status, 400)
  const account = database(db => db.prepare('SELECT * FROM EmailAccounts WHERE Email=?').get('user@example.test'))
  assert.match(account.Subject, /^email:[a-f0-9]{32}$/)
  const consent = await main(returnUrl); assert.equal(consent.status, 200)
  const approval = form(await consent.text()); approval.set('decision', 'allow')
  const approved = await main('/auth/connect/authorize', { method: 'POST', body: approval })
  const callback = new URL(approved.headers.get('location')); assert.equal(callback.searchParams.get('state'), 'email-state')
  const exchange = await fetch(issuer + 'connect/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', client_id: 'email-app', code: callback.searchParams.get('code'), redirect_uri: redirect, code_verifier: verifier }) })
  assert.equal(exchange.status, 200)
  const tokens = await exchange.json(), claims = JSON.parse(Buffer.from(tokens.id_token.split('.')[1], 'base64url'))
  assert.equal(claims.sub, account.Subject); assert.equal(claims.email, 'user@example.test'); assert.equal(claims.email_verified, true)
  const userinfo = await (await fetch(issuer + 'connect/userinfo', { headers: { Authorization: 'Bearer ' + tokens.access_token } })).json()
  assert.equal(userinfo.sub, account.Subject); assert.equal(userinfo.email_verified, true)
  const privateVerifier = randomBytes(32).toString('base64url'), privateQuery = new URLSearchParams(query)
  privateQuery.set('scope', 'openid profile'); privateQuery.set('code_challenge', createHash('sha256').update(privateVerifier).digest('base64url'))
  const privateApproval = await main('/auth/connect/authorize?' + privateQuery)
  const privateCode = new URL(privateApproval.headers.get('location')).searchParams.get('code')
  const privateTokens = await (await fetch(issuer + 'connect/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', client_id: 'email-app', code: privateCode, redirect_uri: redirect, code_verifier: privateVerifier }) })).json()
  const privateClaims = JSON.parse(Buffer.from(privateTokens.id_token.split('.')[1], 'base64url'))
  assert(!privateClaims.email && !privateClaims.email_verified)
  database(db => db.prepare('UPDATE EmailChallenges SET LastSent=0 WHERE Email=?').run('user@example.test'))
  const returning = browser(), returningPage = await send(returning, 'user@example.test')
  const returningFields = form(await returningPage.text(), '/auth/login/email/verify'), returningCode = receivedCode('user@example.test')
  const races = await Promise.all([verify(returning, returningFields, returningCode), verify(returning, returningFields, returningCode)])
  assert.deepEqual(races.map(response => response.status).sort(), [302, 400])
  assert.equal(database(db => db.prepare('SELECT Subject FROM EmailAccounts WHERE Email=?').get('user@example.test')).Subject, account.Subject)
  const limited = browser(), locked = await send(limited, 'locked@example.test')
  const lockedFields = form(await locked.text(), '/auth/login/email/verify'), lockedCode = receivedCode('locked@example.test')
  for (let attempt = 0; attempt < 5; attempt++) assert.equal((await verify(limited, lockedFields, 'not-six-digits')).status, 400)
  assert.equal((await verify(limited, lockedFields, lockedCode)).status, 400)
  const expired = browser(), expiredPage = await send(expired, 'expired@example.test'), expiredFields = form(await expiredPage.text(), '/auth/login/email/verify')
  database(db => db.prepare('UPDATE EmailChallenges SET ExpiresAt=0 WHERE Email=?').run('expired@example.test'))
  assert.equal((await verify(expired, expiredFields, receivedCode('expired@example.test'))).status, 400)
  database(db => db.prepare('UPDATE EmailChallenges SET LastSent=0, DailyCount=10 WHERE Email=?').run('expired@example.test'))
  assert.equal((await send(expired, 'expired@example.test')).status, 429)
  const rate = browser()
  for (let attempt = 0; attempt < 5; attempt++) assert.equal((await send(rate, 'invalid')).status, 400)
  assert.equal((await send(rate, 'other@example.test')).status, 429)
  failDelivery = true
  assert.equal((await send(browser(), 'failed@example.test')).status, 502)
  assert.equal(database(db => db.prepare('SELECT Used FROM EmailChallenges WHERE Email=?').get('failed@example.test')).Used, 1)
  failDelivery = false
  database(db => db.exec('UPDATE EmailSendBudget SET Count=100;'))
  assert.equal((await send(browser(), 'global-limit@example.test')).status, 429)
  assert.equal(database(db => db.prepare('SELECT COUNT(*) AS n FROM EmailChallenges WHERE Email=?').get('global-limit@example.test')).n, 0)
  // Simulate upgrading an existing pre-email database and preserve its OpenIddict client and token records.
  await stop()
  const previousClients = database(db => db.prepare('SELECT COUNT(*) AS n FROM OpenIddictApplications').get().n)
  const previousTokens = database(db => db.prepare('SELECT COUNT(*) AS n FROM OpenIddictTokens').get().n)
  database(db => db.exec('DROP TABLE EmailAccounts; DROP TABLE EmailChallenges; DROP TABLE EmailSendBudget;'))
  await start()
  assert.equal(database(db => db.prepare('SELECT COUNT(*) AS n FROM OpenIddictApplications').get().n), previousClients)
  assert.equal(database(db => db.prepare('SELECT COUNT(*) AS n FROM OpenIddictTokens').get().n), previousTokens)
  assert.equal(database(db => db.prepare('SELECT COUNT(*) AS n FROM EmailAccounts').get().n), 0)
  assert(!output.includes('fake-smtp-secret') && !output.includes(code))
  console.log('PASS: SMTP delivery, CSRF/open redirect rejection, email normalization and registration, hashed codes, cooldown/daily/IP limits, attempt lockout, expiry/replay, restart persistence, email OIDC identity, delivery failure and existing database upgrade')
} finally { await stop(); await new Promise(resolve => smtp.close(resolve)) }
