const $ = id => document.getElementById(id)
const form = $('post-form')
let csrfToken = ''
let indexSha = ''
let publishedSha = ''
let deploymentTimer
let busy = false

function notice(message, error = false) {
  $('notice').textContent = message
  $('notice').classList.toggle('error', error)
}

async function api(path, options = {}) {
  const response = await fetch(`/admin/api/${path}`, {
    ...options,
    headers: { 'X-CSRF-Token': csrfToken, ...options.headers },
    credentials: 'same-origin',
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401) { clearTimeout(deploymentTimer); await loadSession() }
    throw new Error(data.error || (response.status === 401 ? '登录已过期，请重新登录。' : '操作失败，请刷新后重试。'))
  }
  return data
}

function postData() {
  const data = new FormData(form)
  data.set('indexSha', indexSha)
  data.set('replace', String(form.elements.replace.checked))
  return data
}

function setBusy(value) {
  busy = value
  for (const control of form.elements) control.disabled = value
  $('publish').disabled = value || $('preview-section').hidden
}

async function loadPosts() {
  const data = await api('posts')
  indexSha = data.indexSha
  $('posts').replaceChildren(...data.posts.map(post => {
    const item = document.createElement('li')
    const button = document.createElement('button')
    const date = document.createElement('small')
    button.type = 'button'
    button.textContent = post.title
    date.textContent = post.date
    button.onclick = () => {
      if (busy) return
      form.elements.title.value = post.title
      form.elements.slug.value = post.url.split('/').pop().replace(/\.html$/, '')
      form.elements.date.value = post.date
      form.elements.category.value = post.category
      form.elements.tags.value = (post.tags || []).join(', ')
      form.elements.excerpt.value = post.excerpt || ''
      form.elements.replace.checked = true
      form.elements.file.value = ''
      form.elements.body.value = ''
      invalidatePreview()
      notice('已选择文章。请上传完整正文并预览，然后发布更新。')
      form.scrollIntoView({ behavior: 'smooth' })
    }
    item.append(button, date)
    return item
  }))
}

async function loadDeployments() {
  try {
    const runs = await api('deployments')
    const run = publishedSha ? runs.find(item => item.sha === publishedSha) : runs[0]
    $('deployment').textContent = !run ? '提交已保存，等待部署工作流启动。'
      : run.status !== 'completed' ? '网站正在构建和部署，完成后会自动更新。'
      : run.conclusion === 'success' ? '网站部署成功。'
      : `部署未成功（${run.conclusion || '未知状态'}），请打开部署记录查看。`
    if (publishedSha && (!run || run.status !== 'completed')) deploymentTimer = setTimeout(loadDeployments, 15000)
  } catch (error) { $('deployment').textContent = error.message }
}

async function loadSession() {
  const response = await fetch('/admin/api/session', { credentials: 'same-origin' })
  if (!response.ok) throw new Error('后台暂时无法连接。')
  const session = await response.json()
  csrfToken = session.csrfToken
  $('login').hidden = session.authenticated
  $('workspace').hidden = !session.authenticated
  $('logout').hidden = !session.authenticated
  $('setup').hidden = session.configured
  $('login-link').hidden = !session.configured
  $('username').textContent = session.authenticated ? `已登录：${session.username}` : ''
  return session
}

function invalidatePreview() {
  $('preview-section').hidden = true
  $('publish').disabled = true
  $('preview-frame').removeAttribute('srcdoc')
}
form.addEventListener('input', invalidatePreview)
form.addEventListener('change', invalidatePreview)

$('preview').onclick = async () => {
  if (!form.reportValidity() || busy) return
  const data = postData()
  setBusy(true)
  try {
    const post = await api('preview', { method: 'POST', body: data })
    $('preview-frame').srcdoc = post.html
    $('preview-section').hidden = false
    notice('预览已生成。确认标题、地址和正文后，点击发布到网站。')
  } catch (error) { notice(error.message, true) }
  finally { setBusy(false) }
}

form.onsubmit = async event => {
  event.preventDefault()
  if (busy || $('preview-section').hidden || !form.reportValidity()) return
  const data = postData()
  const action = form.elements.replace.checked ? '更新' : '发布'
  if (!window.confirm(`确认${action}《${form.elements.title.value}》到网站？`)) return
  setBusy(true)
  notice('正在提交文章，请稍候…')
  try {
    const result = await api('posts', { method: 'POST', body: data })
    publishedSha = result.sha
    notice(`文章已提交（${result.sha.slice(0, 7)}），等待网站部署完成。`)
    invalidatePreview()
    await loadPosts()
    clearTimeout(deploymentTimer)
    await loadDeployments()
  } catch (error) { notice(error.message, true) }
  finally { setBusy(false) }
}
$('refresh').onclick = async () => {
  if (busy) return
  try { await loadPosts(); await loadDeployments(); notice('列表已刷新。') }
  catch (error) { notice(error.message, true) }
}
$('logout').onclick = async () => {
  try { await api('logout', { method: 'POST' }); window.location.reload() }
  catch (error) { notice(error.message, true) }
}

const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
const part = name => parts.find(item => item.type === name).value
form.elements.date.value = `${part('year')}-${part('month')}-${part('day')}`
;(async () => {
  try {
    if (new URLSearchParams(location.search).has('error')) notice('GitHub 登录未完成，或该账号没有后台权限。', true)
    const session = await loadSession()
    if (session.authenticated) { await loadPosts(); await loadDeployments() }
  } catch (error) { notice(error.message, true) }
})()
