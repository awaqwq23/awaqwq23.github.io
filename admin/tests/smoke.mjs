import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const admin = resolve(dirname(fileURLToPath(import.meta.url)), '..')
let ownerId = 26668842
let indexSha = 'index-before'
let indexContent = [{ title: 'Existing', date: '2026-01-01', category: 'life', tags: [], url: '/blog/posts/existing.html' }]
let conflict = false
let corrupted = false
const writes = []
let tokenRequests = 0
let expectedChallenge = ''
const fakeToken = 'fake-test-token-never-return-to-browser'
const mock = createServer(async (request, response) => {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const text = Buffer.concat(chunks).toString()
  const url = new URL(request.url, 'http://localhost')
  response.setHeader('Content-Type', 'application/json')
  const reply = data => response.end(JSON.stringify(data))
  if (url.pathname === '/token') {
    tokenRequests++
    const params = new URLSearchParams(text)
    assert.equal(params.get('client_secret'), 'fake-secret')
    assert.equal(createHash('sha256').update(params.get('code_verifier')).digest('base64url'), expectedChallenge)
    return reply({ access_token: fakeToken, token_type: 'bearer', scope: 'public_repo' })
  }
  if (url.pathname === '/user') return reply({ id: ownerId, login: ownerId === 26668842 ? 'awaqwq23' : 'someone-else' })
  assert.equal(request.headers.authorization, `Bearer ${fakeToken}`)
  const prefix = '/repos/awaqwq23/awaqwq23.github.io/'
  assert(url.pathname.startsWith(prefix))
  const path = url.pathname.slice(prefix.length)
  if (request.method === 'GET') {
    if (path === 'git/ref/heads/main') return reply({ object: { sha: 'head-before' } })
    if (path === 'git/commits/head-before') return reply({ tree: { sha: 'base-tree' } })
    if (path === 'git/trees/base-tree') return reply({ truncated: false, tree: [{ path: 'public/blog/posts/unindexed.html' }, { path: 'docs/blog/source-only.md' }, { path: 'docs/blog/long-extension.markdown' }] })
    if (path === 'contents/public/blog/posts/index.json') return reply({ sha: indexSha, content: Buffer.from(corrupted ? '{broken' : JSON.stringify(indexContent)).toString('base64') })
    if (path === 'actions/workflows/deploy.yml/runs') return reply({ workflow_runs: [{ head_sha: 'new-commit', status: 'completed', conclusion: 'success', html_url: 'https://github.com/example/run' }] })
  }
  const data = JSON.parse(text)
  writes.push({ method: request.method, path, data })
  if (path === 'git/blobs') return reply({ sha: 'source-blob' })
  if (path === 'git/trees') return reply({ sha: 'new-tree' })
  if (path === 'git/commits') return reply({ sha: 'new-commit' })
  if (path === 'git/refs/heads/main') {
    assert.equal(data.force, false)
    if (conflict) { response.statusCode = 422; return reply({ message: 'Not a fast forward' }) }
    return reply({ object: { sha: data.sha } })
  }
  response.statusCode = 404
  reply({ error: path })
})
mock.listen(0, '127.0.0.1')
await once(mock, 'listening')
const provider = `http://127.0.0.1:${mock.address().port}`
const portProbe = createServer().listen(0, '127.0.0.1')
await once(portProbe, 'listening')
const port = portProbe.address().port
await new Promise(resolve => portProbe.close(resolve))
const base = `http://127.0.0.1:${port}`
const child = spawn('dotnet', ['bin/Release/net10.0/SiteAdmin.dll'], {
  cwd: admin,
  env: {
    ...process.env, ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: base,
    GitHub__ClientId: 'fake-id', GitHub__ClientSecret: 'fake-secret', GitHub__TestProvider: provider,
    Site__Origin: base, Site__KeyDirectory: resolve(admin, '.test-run/keys'),
    Logging__LogLevel__Default: 'Warning', Logging__LogLevel__Microsoft: 'Warning',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let serverOutput = ''
child.stdout.on('data', chunk => { serverOutput = (serverOutput + chunk).slice(-5000) })
child.stderr.on('data', chunk => { serverOutput = (serverOutput + chunk).slice(-5000) })

function browser() {
  const cookies = new Map()
  let csrf = ''
  const request = async (path, options = {}) => {
    const headers = new Headers(options.headers)
    headers.set('Cookie', [...cookies].map(([key, value]) => `${key}=${value}`).join('; '))
    if (csrf && !headers.has('X-CSRF-Token')) headers.set('X-CSRF-Token', csrf)
    const response = await fetch(base + path, { ...options, headers, redirect: 'manual' })
    for (const cookie of response.headers.getSetCookie()) {
      assert(!cookie.includes(fakeToken), 'GitHub token leaked in cookie')
      const pair = cookie.split(';')[0]
      const separator = pair.indexOf('=')
      const name = pair.slice(0, separator)
      const value = pair.slice(separator + 1)
      if (value) cookies.set(name, value)
      else cookies.delete(name)
    }
    return response
  }
  return {
    request,
    async session() { const response = await request('/admin/api/session'); assert.equal(response.status, 200); const data = await response.json(); csrf = data.csrfToken; return data },
    async login(badState = false) {
      const start = await request('/admin/login')
      assert.equal(start.status, 302)
      const authorize = new URL(start.headers.get('location'))
      assert.equal(authorize.searchParams.get('scope'), 'public_repo')
      assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256')
      assert.equal(authorize.searchParams.get('redirect_uri'), base + '/admin/signin-github')
      expectedChallenge = authorize.searchParams.get('code_challenge')
      const callback = '/admin/signin-github?code=fake-code&state=' + encodeURIComponent(badState ? 'forged' : authorize.searchParams.get('state'))
      return request(callback)
    },
  }
}
function post(overrides = {}) {
  const data = new FormData()
  const values = { title: 'Test article', slug: 'test-article', date: '2026-10-14', category: 'life', tags: 'test,安全', body: '<script>alert(1)</script>\n第二段', indexSha: 'index-before', replace: 'false', ...overrides }
  for (const [key, value] of Object.entries(values)) data.set(key, value)
  return data
}
try {
  for (let attempt = 0; ; attempt++) {
    try { const health = await fetch(base + '/admin/health'); if (health.ok) break } catch {}
    if (attempt > 60 || child.exitCode !== null) throw new Error('Server did not start: ' + serverOutput)
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  const stranger = browser()
  assert.equal((await stranger.request('/admin/')).status, 200)
  assert.equal((await stranger.request('/admin')).status, 200)
  assert.equal((await stranger.request('/admin/assets/admin.js')).status, 200)
  assert.equal((await stranger.session()).authenticated, false)
  assert.equal((await stranger.request('/admin/api/posts')).status, 401)
  assert.equal((await stranger.request('/admin/api/posts', { method: 'POST', body: post() })).status, 401)
  const forged = browser()
  const beforeTokens = tokenRequests
  assert.match((await forged.login(true)).headers.get('location'), /error=login/)
  assert.equal(tokenRequests, beforeTokens, 'Forged OAuth state reached token exchange')
  ownerId = 12345
  const otherOwner = browser()
  assert.match((await otherOwner.login()).headers.get('location'), /error=login/)
  assert.equal((await otherOwner.session()).authenticated, false)
  ownerId = 26668842
  const owner = browser()
  const loggedIn = await owner.login()
  assert.equal(loggedIn.status, 302)
  assert(loggedIn.headers.getSetCookie().some(cookie => cookie.startsWith('awa.admin.auth=') && /httponly/i.test(cookie) && cookie.includes('path=/admin')))
  assert.equal((await owner.session()).authenticated, true)
  assert.equal((await owner.request('/admin/api/posts')).status, 200)
  assert.equal((await owner.request('/admin/api/posts', { method: 'POST', headers: { 'X-CSRF-Token': 'forged' }, body: post() })).status, 400)
  assert.equal(writes.length, 0)
  assert.equal((await owner.request('/admin/api/preview', { method: 'POST', body: post({ slug: '../../escape' }) })).status, 400)
  const badWord = post(); badWord.set('file', new Blob(['not a zip']), 'broken.docx')
  assert.equal((await owner.request('/admin/api/preview', { method: 'POST', body: badWord })).status, 400)
  const badText = post(); badText.set('file', new Blob([new Uint8Array([255])]), 'broken.txt')
  assert.equal((await owner.request('/admin/api/preview', { method: 'POST', body: badText })).status, 400)
  const preview = await owner.request('/admin/api/preview', { method: 'POST', body: post() })
  assert.equal(preview.status, 200)
  const article = await preview.json()
  assert(!article.html.includes('<script>'))
  assert(!article.html.includes('style='), 'Preview must not depend on inline styles forbidden by CSP')
  assert(article.html.includes('&lt;script&gt;'))
  const wordData = post()
  wordData.set('file', new Blob([await readFile(resolve(admin, '../docs/blog/24.6.1说说.docx'))]), 'article.docx')
  const wordPreview = await owner.request('/admin/api/preview', { method: 'POST', body: wordData })
  assert.equal(wordPreview.status, 200)
  assert((await wordPreview.json()).html.includes('<p'))
  const markdown = '# 标题\n\n- 列表\n\n```js\nconst n = 1\n```\n\n| 列一 | 列二 |\n| --- | --- |\n| A | B |\n\n[正常链接](https://example.test/)\n![图片](https://example.test/image.png)\n\n<script>alert(1)</script>'
  const markdownData = post({ slug: 'markdown-post' })
  markdownData.set('file', new Blob([markdown]), 'article.md')
  const markdownPreview = await owner.request('/admin/api/preview', { method: 'POST', body: markdownData })
  assert.equal(markdownPreview.status, 200)
  const markdownHtml = (await markdownPreview.json()).html
  for (const markup of ['<h1>', '<ul>', '<pre>', '<table>', '<img', '&lt;script&gt;']) assert(markdownHtml.includes(markup), markup)
  assert(!markdownHtml.includes('<script>') && !markdownHtml.includes('onerror='))
  for (const unsafe of ['[x](javascript:alert%281%29)', '[x](data:text/html,evil)', '[x](//evil.test/x)', '![x](http://example.test/img)', '[x](java&#x73;cript:alert%281%29)', '<javascript:alert(1)>']) {
    const unsafeData = post({ body: unsafe, format: 'markdown' })
    assert.equal((await owner.request('/admin/api/preview', { method: 'POST', body: unsafeData })).status, 400, unsafe)
  }
  const typed = await owner.request('/admin/api/preview', { method: 'POST', body: post({ body: '## Typed Markdown', format: 'markdown' }) })
  assert.equal(typed.status, 200); assert((await typed.json()).html.includes('<h2>Typed Markdown</h2>'))
  const result = await owner.request('/admin/api/posts', { method: 'POST', body: post() })
  assert.equal(result.status, 200)
  assert.equal((await result.json()).sha, 'new-commit')
  assert.deepEqual(writes.map(item => item.path), ['git/blobs', 'git/trees', 'git/commits', 'git/refs/heads/main'])
  const tree = writes[1].data
  assert.equal(tree.base_tree, 'base-tree')
  assert.deepEqual(tree.tree.map(item => item.path), ['docs/blog/test-article.txt', 'public/blog/posts/test-article.html', 'public/blog/posts/index.json'])
  const updatedIndex = JSON.parse(tree.tree[2].content)
  assert.equal(updatedIndex.length, 2)
  assert(updatedIndex.some(item => item.title === 'Existing'), 'Existing article was lost')
  assert.deepEqual(writes[2].data.parents, ['head-before'])
  const mdPublished = await owner.request('/admin/api/posts', { method: 'POST', body: markdownData })
  assert.equal(mdPublished.status, 200)
  assert.equal(writes.at(-3).data.tree[0].path, 'docs/blog/markdown-post.md')
  assert.equal(Buffer.from(writes.at(-4).data.content, 'base64').toString(), markdown)
  const writeCount = writes.length
  indexSha = 'changed-index'
  assert.equal((await owner.request('/admin/api/posts', { method: 'POST', body: post() })).status, 409)
  assert.equal(writes.length, writeCount)
  assert.equal((await owner.request('/admin/api/posts', { method: 'POST', body: post({ slug: 'unindexed' }) })).status, 409)
  for (const slug of ['source-only', 'long-extension'])
    assert.equal((await owner.request('/admin/api/posts', { method: 'POST', body: post({ slug }) })).status, 409)
  assert.equal(writes.length, writeCount)
  indexSha = 'index-before'
  assert.equal((await owner.request('/admin/api/posts', { method: 'POST', body: post({ slug: 'existing' }) })).status, 409)
  assert.equal(writes.length, writeCount)
  corrupted = true
  assert.equal((await owner.request('/admin/api/posts', { method: 'POST', body: post() })).status, 502)
  corrupted = false
  conflict = true
  assert.equal((await owner.request('/admin/api/posts', { method: 'POST', body: post() })).status, 409)
  assert.equal(writes.at(-1).data.force, false)
  assert.equal((await owner.request('/admin/api/deployments')).status, 200)
  assert.equal((await owner.request('/admin/api/logout', { method: 'POST' })).status, 200)
  assert.equal((await owner.session()).authenticated, false)
  assert.equal((await owner.request('/admin/api/posts')).status, 401)
  console.log('PASS: OAuth state/PKCE/owner restriction, server-side token, CSRF, DOCX/text/Markdown validation, safe Markdown rendering and source publication, atomic publication, stale/duplicate/conflict protection and logout')
} finally {
  child.kill()
  await new Promise(resolve => mock.close(resolve))
}
