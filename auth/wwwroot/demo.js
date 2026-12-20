const authority = `${location.origin}/auth/`
const clientId = 'awa-login-demo'
const callback = `${location.origin}/auth/demo/callback`
let accessToken
let identityToken
const $ = id => document.getElementById(id)
const encode = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

$('login').onclick = async () => {
  const verifier = encode(crypto.getRandomValues(new Uint8Array(32)))
  const state = encode(crypto.getRandomValues(new Uint8Array(24)))
  const challenge = encode(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
  sessionStorage.setItem('awa.demo.pkce', JSON.stringify({ verifier, state, started: Date.now() }))
  const query = new URLSearchParams({ client_id: clientId, redirect_uri: callback, response_type: 'code', scope: 'openid profile email', state, code_challenge: challenge, code_challenge_method: 'S256' })
  location.assign(`${authority}connect/authorize?${query}`)
}
$('logout').onclick = async () => {
  try {
    const response = await fetch(`${authority}connect/revoke`, { method: 'POST', body: new URLSearchParams({ client_id: clientId, token: accessToken, token_type_hint: 'access_token' }) })
    if (!response.ok) throw new Error('令牌撤销失败，请稍后重试。')
    accessToken = undefined
    $('identity').textContent = ''
    const query = new URLSearchParams({ client_id: clientId, post_logout_redirect_uri: `${location.origin}/auth/demo/`, ...(identityToken ? { id_token_hint: identityToken } : {}) })
    location.assign(`${authority}connect/logout?${query}`)
  } catch (error) { $('notice').textContent = error.message }
}
;(async () => {
  const query = new URLSearchParams(location.search)
  if (!query.has('code') && !query.has('error')) return
  const saved = sessionStorage.getItem('awa.demo.pkce')
  sessionStorage.removeItem('awa.demo.pkce')
  const flow = saved ? JSON.parse(saved) : null
  try {
    if (!flow || query.get('state') !== flow.state || Date.now() - flow.started > 600000) throw new Error('登录回调验证失败，请重新登录。')
    if (query.has('error')) throw new Error('登录未完成：' + query.get('error'))
    const response = await fetch(`${authority}connect/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId, redirect_uri: callback, code: query.get('code'), code_verifier: flow.verifier }) })
    const token = await response.json()
    if (!response.ok) throw new Error('授权码兑换失败，请重新登录。')
    accessToken = token.access_token
    identityToken = token.id_token
    const profile = await fetch(`${authority}connect/userinfo`, { headers: { Authorization: `Bearer ${accessToken}` }, credentials: 'omit' })
    if (!profile.ok) throw new Error('登录身份验证失败。')
    // The server validates the token; do not trust an unverified ID-token payload in the browser.
    $('identity').textContent = JSON.stringify(await profile.json(), null, 2)
    $('notice').textContent = '登录成功。令牌仅保存在当前页面内存中。'
    $('login').hidden = true
    $('logout').hidden = false
  } catch (error) { $('notice').textContent = error.message }
  finally { history.replaceState({}, '', location.pathname) }
})()
