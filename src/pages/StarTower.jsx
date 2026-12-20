import { useEffect, useMemo, useRef, useState } from 'react'

const STORAGE_KEY = 'awaqwq233-star-tower-gacha-v1'
const ASSET_STORAGE_KEY = 'awaqwq233-star-tower-assets-v1'
const BANNER_STORAGE_KEY = 'awaqwq233-star-tower-banners-v1'
const UPDATE_SOURCES = [
  { label: '国服官网公告', url: 'https://stellasora.yostar.cn/news/' },
  { label: '卡池图鉴（社区整理）', url: 'https://wiki.biligame.com/stellasora/%E5%8D%A1%E6%B1%A0%E5%9B%BE%E9%89%B4' },
]
const UPDATE_API = 'https://starrailassistant.top/api/v1/activity/xtlr.json'

const POOLS = [
  { id: 'limited-character', short: '限定角色', label: '旅人限时招募（角色）', type: '角色', pity: 160, reward: 120, share: '五星中 UP 约 60%', carry: true },
  { id: 'limited-secret', short: '限定秘闻', label: '秘闻限时招募（秘闻）', type: '秘闻', pity: 120, reward: 120, share: '五星中 UP 约 75%', carry: false },
  { id: 'permanent-character', short: '常驻角色', label: '旅人常驻招募（普通角色池）', type: '角色', pity: 160, reward: null, share: '常驻池，按游戏内详情为准', carry: false },
  { id: 'permanent-secret', short: '常驻秘闻', label: '秘闻常驻招募（普通秘闻池）', type: '秘闻', pity: 120, reward: null, share: '常驻池，按游戏内详情为准', carry: false },
]

const RESULT_LABELS = { none: '未出五星', up: 'UP 五星', off: '歪五星' }

function readRecords() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

function readStorage(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null')
    return value ?? fallback
  } catch {
    return fallback
  }
}

function newId() { return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` }
function dateValue() { return new Date().toISOString().slice(0, 10) }
function poolById(id) { return POOLS.find(pool => pool.id === id) || POOLS[0] }

function resultValue(value) {
  const text = String(value || '').trim().toLowerCase()
  if (['up', 'up五星', 'up5', '中', '当期'].includes(text)) return 'up'
  if (['off', '歪', '歪五星', '歪5'].includes(text)) return 'off'
  return 'none'
}

function normalizeRecord(item) {
  const pulls = Math.max(1, Number(item.pulls || item.count || 1) || 1)
  const result = resultValue(item.result || item.outcome)
  const hitAt = result === 'none' ? 0 : Math.min(pulls, Math.max(1, Number(item.hitAt || item.hit_at || pulls) || pulls))
  return {
    id: item.id || newId(),
    date: item.date || dateValue(),
    banner: String(item.banner || item.poolName || '').trim(),
    pool: POOLS.some(pool => pool.id === item.pool) ? item.pool : 'limited-character',
    pulls, result, hitAt,
    name: String(item.name || item.item || '').trim(),
    note: String(item.note || '').trim(),
    createdAt: Number(item.createdAt) || Date.now(),
  }
}

function recordKey(record) {
  return [record.date, record.pool, record.banner, record.pulls, record.result, record.hitAt, record.name, record.note].join('|')
}

function mergeRecords(existing, incoming) {
  const seen = new Set(existing.map(recordKey))
  const appended = incoming.filter(record => {
    const key = recordKey(record)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return { records: [...existing, ...appended], added: appended.length, skipped: incoming.length - appended.length }
}

function sortRecords(records) {
  return [...records].sort((a, b) => `${a.date}-${a.createdAt}`.localeCompare(`${b.date}-${b.createdAt}`))
}

function calculate(records, poolId) {
  const pool = poolById(poolId)
  const relevant = sortRecords(records.filter(record => record.pool === poolId))
  let currentPity = 0
  let totalPulls = 0
  let fiveStars = 0
  let up = 0
  let off = 0
  let maxPity = 0
  let lastHit = null
  let guaranteed = false
  let latestBanner = ''
  if (relevant.length) latestBanner = [...relevant].reverse().find(record => record.banner)?.banner || ''
  const bannerPulls = relevant.filter(record => (latestBanner ? record.banner === latestBanner : !record.banner)).reduce((sum, record) => sum + record.pulls, 0)

  relevant.forEach(record => {
    totalPulls += record.pulls
    if (record.result === 'none') {
      currentPity += record.pulls
      return
    }
    const hit = currentPity + record.hitAt
    fiveStars += 1
    maxPity = Math.max(maxPity, hit)
    lastHit = hit
    if (record.result === 'up') { up += 1; guaranteed = false } else { off += 1; guaranteed = pool.carry }
    currentPity = record.pulls - record.hitAt
  })

  return { pool, records: relevant, totalPulls, fiveStars, up, off, currentPity, maxPity, lastHit, guaranteed, bannerPulls }
}

function averagePity(records) {
  let pity = 0
  const hits = []
  sortRecords(records).forEach(record => {
    if (record.result === 'none') { pity += record.pulls; return }
    hits.push(pity + record.hitAt)
    pity = record.pulls - record.hitAt
  })
  return hits.length ? Math.round((hits.reduce((sum, value) => sum + value, 0) / hits.length) * 10) / 10 : null
}

function rating(pity) {
  if (pity === null) return { label: '还没有五星落点', className: 'neutral', detail: '再记录几次结果，就能给出欧非评价。' }
  if (pity <= 20) return { label: '天选之子', className: 'lucky', detail: '20 抽内出五星，属于极欧。' }
  if (pity <= 50) return { label: '欧皇', className: 'lucky', detail: '50 抽内出五星，运气明显高于平均。' }
  if (pity <= 80) return { label: '正常波动', className: 'normal', detail: '落点在常见区间内。' }
  if (pity <= 120) return { label: '非酋预警', className: 'unlucky', detail: '已经进入偏非区间。' }
  return { label: '大非酋', className: 'unlucky', detail: '接近或触发大保底，建议留意资源规划。' }
}

function parseImport(text) {
  const source = text.trim()
  if (!source) return []
  if (source.startsWith('[')) {
    const data = JSON.parse(source)
    return Array.isArray(data) ? data.map(normalizeRecord) : []
  }
  if (source.startsWith('{')) {
    const data = JSON.parse(source)
    return Array.isArray(data.records) ? data.records.map(normalizeRecord) : []
  }
  return source.split(/\r?\n/).filter(Boolean).map((line, index) => {
    const values = line.split(/[,|\t]/).map(value => value.trim())
    if (index === 0 && /date|日期/i.test(values[0])) return null
    const [date, pool, pulls, result, hitAt, name, banner, note] = values
    return normalizeRecord({ date, pool, pulls, result, hitAt, name, banner, note })
  }).filter(Boolean)
}

function Stat({ label, value, note }) {
  return <div className="stella-stat"><span>{label}</span><strong>{value}</strong>{note && <small>{note}</small>}</div>
}

export default function StarTower() {
  const [records, setRecords] = useState(readRecords)
  const [assets, setAssets] = useState(() => readStorage(ASSET_STORAGE_KEY, []))
  const [banners, setBanners] = useState(() => readStorage(BANNER_STORAGE_KEY, []))
  const [poolId, setPoolId] = useState('limited-character')
  const [date, setDate] = useState(dateValue)
  const [banner, setBanner] = useState('')
  const [pulls, setPulls] = useState('10')
  const [result, setResult] = useState('none')
  const [hitAt, setHitAt] = useState('10')
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [importText, setImportText] = useState('')
  const [message, setMessage] = useState('')
  const [showImport, setShowImport] = useState(false)
  const [showGuide, setShowGuide] = useState(false)
  const [assetType, setAssetType] = useState('角色')
  const [assetName, setAssetName] = useState('')
  const [bannerName, setBannerName] = useState('')
  const [bannerType, setBannerType] = useState('角色')
  const [bannerDate, setBannerDate] = useState('')
  const [remoteUpdate, setRemoteUpdate] = useState(null)
  const [remoteState, setRemoteState] = useState('等待读取')
  const fileInput = useRef(null)
  const assetInput = useRef(null)

  const stats = useMemo(() => calculate(records, poolId), [records, poolId])
  const avg = useMemo(() => averagePity(stats.records), [stats.records])
  const evaluation = rating(stats.lastHit)
  const progress = stats.pool.pity ? Math.min(100, (stats.currentPity / stats.pool.pity) * 100) : 0
  const rewardProgress = stats.pool.reward ? Math.min(100, (stats.bannerPulls / stats.pool.reward) * 100) : 0
  const chartRows = useMemo(() => {
    let pity = 0
    return stats.records.map(record => {
      const start = pity
      const hitPity = record.result === 'none' ? null : start + record.hitAt
      pity = record.result === 'none' ? start + record.pulls : record.pulls - record.hitAt
      return { ...record, hitPity }
    })
  }, [stats.records])
  const chartMax = Math.max(1, ...chartRows.map(record => record.pulls))

  useEffect(() => {
    refreshUpdates()
  }, [])

  function persist(next) { setRecords(next); localStorage.setItem(STORAGE_KEY, JSON.stringify(next)) }
  function persistAssets(next) { setAssets(next); localStorage.setItem(ASSET_STORAGE_KEY, JSON.stringify(next)) }
  function persistBanners(next) { setBanners(next); localStorage.setItem(BANNER_STORAGE_KEY, JSON.stringify(next)) }

  function addRecord(event) {
    event.preventDefault()
    const count = Math.max(1, Number(pulls) || 1)
    const normalized = normalizeRecord({ date, banner, pool: poolId, pulls: count, result, hitAt: result === 'none' ? 0 : hitAt, name, note })
    persist([...records, normalized])
    setMessage(`已记录 ${count} 抽`)
    setName(''); setNote('')
  }

  function importRecords(text = importText) {
    try {
      const incoming = parseImport(text)
      if (!incoming.length) throw new Error('没有识别到有效记录')
      const merged = mergeRecords(records, incoming)
      persist(merged.records)
      setImportText('')
      setMessage(`已接上 ${merged.added} 条新记录，跳过重复 ${merged.skipped} 条`)
    } catch (error) { setMessage(`导入失败：${error.message}`) }
  }

  function readFile(event) {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => importRecords(String(reader.result || ''))
    reader.onerror = () => setMessage('读取文件失败')
    reader.readAsText(file, 'utf-8')
    event.target.value = ''
  }

  function readAsset(event) {
    const file = event.target.files?.[0]
    if (!file || !file.type.startsWith('image/')) {
      setMessage('请选择 PNG、JPG、WEBP 或 GIF 图片')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const item = { id: newId(), name: assetName.trim() || file.name.replace(/\.[^.]+$/, ''), type: assetType, data: String(reader.result || '') }
      persistAssets([...assets, item])
      setAssetName('')
      setMessage(`已保存 ${item.type} 素材：${item.name}`)
    }
    reader.readAsDataURL(file)
    event.target.value = ''
  }

  function addBannerPlaceholder(event) {
    event.preventDefault()
    if (!bannerName.trim()) {
      setMessage('先填写新卡池名称')
      return
    }
    const item = { id: newId(), name: bannerName.trim(), type: bannerType, date: bannerDate, status: '待补图' }
    persistBanners([...banners, item])
    setBannerName('')
    setBannerDate('')
    setMessage(`已建立占位：${item.name}`)
  }

  async function refreshUpdates() {
    setRemoteState('读取中')
    try {
      const response = await fetch(UPDATE_API, { headers: { Accept: 'application/json' } })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data = await response.json()
      setRemoteUpdate(data)
      setRemoteState(`已更新 · ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`)
    } catch (error) {
      setRemoteState(`读取失败：${error.message}`)
    }
  }

  async function readClipboard() {
    try {
      const text = await navigator.clipboard.readText()
      if (!text.trim()) throw new Error('剪贴板是空的')
      setImportText(text)
      setShowImport(true)
      setMessage('已读取剪贴板，请检查格式后点击导入')
    } catch (error) { setMessage(`读取剪贴板失败：${error.message}`) }
  }

  function exportRecords() {
    const payload = JSON.stringify({ app: '星塔旅人抽卡分析器', version: 1, exportedAt: new Date().toISOString(), records }, null, 2)
    const url = URL.createObjectURL(new Blob([payload], { type: 'application/json;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url; link.download = `星塔旅人抽卡记录-${dateValue()}.json`; link.click(); URL.revokeObjectURL(url)
    setMessage(`已导出 ${records.length} 条记录`)
  }

  async function exportImage() {
    const exportRows = chartRows.slice(-10)
    const exportImages = await Promise.all(exportRows.map(record => {
      const asset = assets.find(item => item.name === record.name)
      if (!asset) return null
      return new Promise(resolve => {
        const image = new Image()
        image.onload = () => resolve(image)
        image.onerror = () => resolve(null)
        image.src = asset.data
      })
    }))
    const canvas = document.createElement('canvas')
    canvas.width = 1400
    canvas.height = 900
    const context = canvas.getContext('2d')
    const gradient = context.createLinearGradient(0, 0, canvas.width, 0)
    gradient.addColorStop(0, '#0b1f4b')
    gradient.addColorStop(1, '#1686bf')
    context.fillStyle = '#f4f8fc'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = gradient
    context.fillRect(0, 0, canvas.width, 190)
    context.fillStyle = '#ffffff'
    context.font = '700 42px "Microsoft YaHei", sans-serif'
    context.fillText('星塔旅人 · 抽卡分析', 60, 78)
    context.font = '500 21px "Microsoft YaHei", sans-serif'
    context.fillStyle = '#b7e8ff'
    context.fillText(`${stats.pool.label}  |  导出时间 ${dateValue()}`, 62, 122)
    const cards = [[`累计抽数`, `${stats.totalPulls}`], [`五星次数`, `${stats.fiveStars}`], [`平均出金`, avg === null ? '—' : `${avg} 抽`], [`当前垫抽`, `${stats.currentPity} / ${stats.pool.pity}`]]
    cards.forEach((card, index) => {
      const x = 60 + index * 325
      context.fillStyle = '#ffffff'
      context.roundRect(x, 225, 290, 110, 16)
      context.fill()
      context.fillStyle = '#64748b'
      context.font = '500 18px "Microsoft YaHei", sans-serif'
      context.fillText(card[0], x + 20, 258)
      context.fillStyle = '#0f172a'
      context.font = '700 31px "Microsoft YaHei", sans-serif'
      context.fillText(card[1], x + 20, 305)
    })
    context.fillStyle = '#0f172a'
    context.font = '700 24px "Microsoft YaHei", sans-serif'
    context.fillText(`抽数柱状图 · ${evaluation.label}`, 60, 395)
    exportRows.forEach((record, index) => {
      const y = 438 + index * 39
      const tone = record.result === 'up' && record.hitPity <= 50 ? '#14b8a6' : record.result !== 'none' && record.hitPity > 80 ? '#ec4899' : '#3b82f6'
      const width = Math.max(44, (record.pulls / chartMax) * 920)
      context.fillStyle = '#dbe5ef'
      context.roundRect(350, y, 940, 25, 12)
      context.fill()
      context.fillStyle = tone
      context.roundRect(350, y, width, 25, 12)
      context.fill()
      context.fillStyle = '#475569'
      context.font = '500 16px "Microsoft YaHei", sans-serif'
      const avatar = exportImages[index]
      if (avatar) context.drawImage(avatar, 60, y - 2, 29, 29)
      context.fillText(`${record.name || (record.result === 'none' ? '垫抽' : RESULT_LABELS[record.result])}`, avatar ? 98 : 60, y + 19)
      context.fillStyle = '#ffffff'
      context.font = '700 14px "Microsoft YaHei", sans-serif'
      context.fillText(`${record.pulls} 抽`, 365, y + 18)
    })
    context.fillStyle = '#64748b'
    context.font = '500 15px "Microsoft YaHei", sans-serif'
    context.fillText('分析结果依据已记录数据与当前规则预设生成', 60, 850)
    canvas.toBlob(blob => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `星塔旅人分析-${poolId}-${dateValue()}.png`
      link.click()
      URL.revokeObjectURL(url)
      setMessage('已导出分析图片')
    }, 'image/png')
  }

  function clearAll() {
    if (!window.confirm('确定清空本地抽卡记录吗？此操作不可恢复。')) return
    persist([]); setMessage('记录已清空')
  }

  return (
    <div className="page stella-page">
      <section className="stella-hero"><div><span className="page-kicker">STELLA SORA · CN GACHA LOG</span><h1><span>星塔旅人</span> 抽卡分析器</h1><p>记录国服旅人与秘闻招募，快速查看垫抽、保底、UP 命中和你的欧非程度。</p></div><div className="stella-hero-mark">✦</div></section>

      <section className="stella-pool-tabs" aria-label="选择卡池">{POOLS.map(pool => <button key={pool.id} className={pool.id === poolId ? 'active' : ''} onClick={() => setPoolId(pool.id)}><span>{pool.short}</span><small>{pool.type}</small></button>)}</section>

      <section className="stella-rule-strip"><div><i className="fas fa-shield-heart" /><span>{stats.pool.label}</span></div><div><strong>{stats.pool.pity}</strong><small>五星大保底</small></div>{stats.pool.reward && <div><strong>{stats.pool.reward}</strong><small>当前池奖励进度</small></div>}<div><strong>{stats.pool.carry ? '继承' : '独立'}</strong><small>保底状态</small></div><span className="stella-rule-note">{stats.pool.share}</span></section>

      <section className="stella-overview-grid"><Stat label="累计抽数" value={stats.totalPulls} note="当前选择的池子" /><Stat label="五星次数" value={stats.fiveStars} note={`UP ${stats.up} · 歪 ${stats.off}`} /><Stat label="平均出金" value={avg === null ? '—' : `${avg} 抽`} note="按已记录五星计算" /><Stat label="当前垫抽" value={`${stats.currentPity} 抽`} note={`距离大保底还差 ${Math.max(0, stats.pool.pity - stats.currentPity)} 抽`} /></section>

      <section className="stella-analysis-grid"><article className="stella-card stella-pity-card"><div className="stella-card-heading"><div><span className="page-kicker">PITY STATUS</span><h2>当前保底</h2></div><strong>{stats.currentPity} / {stats.pool.pity}</strong></div><div className="stella-progress"><span style={{ width: `${progress}%` }} /></div><div className="stella-pity-meta"><span>最近五星：{stats.lastHit === null ? '暂无' : `${stats.lastHit} 抽`}</span><span>{stats.guaranteed ? '下个五星必为 UP' : '当前没有记录到必 UP 状态'}</span></div>{stats.pool.reward && <div className="stella-reward"><div><span>当前池 120 抽奖励</span><strong>{stats.bannerPulls} / {stats.pool.reward}</strong></div><div className="stella-progress thin"><span style={{ width: `${rewardProgress}%` }} /></div><small>为避免跨池误算，请给不同卡池填写不同的“卡池名称”。</small></div>}</article><article className={`stella-card stella-rating-card ${evaluation.className}`}><span className="page-kicker">LUCK METER</span><div className="stella-rating-icon">{evaluation.className === 'lucky' ? '✦' : evaluation.className === 'unlucky' ? '…' : '○'}</div><h2>{evaluation.label}</h2><p>{evaluation.detail}</p><small>评价依据最近一次五星落点，不代表概率预测。</small></article></section>

      <section className="stella-workbench"><article className="stella-card stella-form-card"><div className="stella-card-heading"><div><span className="page-kicker">QUICK LOG</span><h2>快速记录抽数</h2></div><span className="stella-live-dot">本地保存</span></div><form onSubmit={addRecord}><div className="stella-form-grid"><label>日期<input type="date" value={date} onChange={event => setDate(event.target.value)} /></label><label>卡池名称<input value={banner} onChange={event => setBanner(event.target.value)} placeholder="如：楓·盏影茜红" /></label><label>本次抽数<input type="number" min="1" max="999" value={pulls} onChange={event => setPulls(event.target.value)} /></label><label>结果<select value={result} onChange={event => setResult(event.target.value)}><option value="none">这段没有出五星</option><option value="up">出了 UP 五星</option><option value="off">出了歪五星</option></select></label>{result !== 'none' && <label>第几抽出五星<input type="number" min="1" max={pulls || 1} value={hitAt} onChange={event => setHitAt(event.target.value)} /></label>}<label>角色 / 秘闻名称<input value={name} onChange={event => setName(event.target.value)} placeholder="可选" /></label></div><label>备注<textarea rows="2" value={note} onChange={event => setNote(event.target.value)} placeholder="例如：十连第 7 抽出金" /></label><div className="stella-form-actions"><button className="btn btn-primary" type="submit"><i className="fas fa-plus" /> 记录这段抽数</button><button type="button" className="btn btn-outline" onClick={() => setShowImport(value => !value)}><i className="fas fa-file-import" /> 粘贴导入</button><button type="button" className="btn btn-outline" onClick={readClipboard}><i className="fas fa-clipboard" /> 读取剪贴板</button><button type="button" className="btn btn-outline" onClick={exportRecords}><i className="fas fa-download" /> 导出备份</button><button type="button" className="btn btn-outline" onClick={exportImage}><i className="fas fa-image" /> 导出分析图</button><button type="button" className="btn btn-outline" onClick={() => fileInput.current?.click()}><i className="fas fa-upload" /> 导入文件</button><button type="button" className="btn btn-outline" onClick={() => setShowGuide(value => !value)}><i className="fas fa-graduation-cap" /> 快速导入教程</button><input ref={fileInput} type="file" accept=".json,.csv,.txt" onChange={readFile} hidden /></div></form>{showImport && <div className="stella-import-box"><textarea rows="5" value={importText} onChange={event => setImportText(event.target.value)} placeholder={'CSV：日期,池子ID,抽数,结果,出金位置,名称,卡池名称,备注\n2026-12-20,limited-character,10,none,0,,,\n2026-12-20,limited-character,10,up,7,楓,盏影茜红,'} /><p>也支持 JSON 数组。导入会按日期、卡池、抽数、结果等字段自动去重，并接在现有记录后面。</p><button className="btn btn-sm btn-primary" onClick={() => importRecords()}>导入记录</button></div>}{showGuide && <div className="stella-guide"><strong>最快方式</strong><ol><li>在游戏抽卡历史或你已有的表格中复制记录。</li><li>点击“读取剪贴板”，确认字段后导入。也可以直接导入之前导出的 JSON。</li><li>清空浏览器缓存前先点“导出备份”，以后在新设备点“导入文件”即可自动去重接上。</li></ol><small>网页不能安全地读取游戏账号、密码或客户端私有接口，不要把登录凭据交给任何第三方页面。</small></div>}{message && <div className="stella-message" role="status">{message}</div>}</article></section>

      <section className="stella-card stella-chart-card"><div className="stella-card-heading"><div><span className="page-kicker">LUCK BARS</span><h2>抽数长度与欧非标注</h2></div><span className="stella-chart-legend"><i className="lucky" />欧 <i className="normal" />正常 <i className="unlucky" />非</span></div>{chartRows.length ? <div className="stella-bars">{chartRows.map((record, index) => { const length = Math.max(10, (record.pulls / chartMax) * 100); const tone = record.result === 'up' && record.hitPity <= 50 ? 'lucky' : record.result !== 'none' && record.hitPity > 80 ? 'unlucky' : 'normal'; const asset = assets.find(item => item.name === record.name); return <div className="stella-bar-row" key={record.id}><div className="stella-bar-label">{asset ? <img src={asset.data} alt="" /> : <span>{index + 1}</span>}<strong>{record.name || (record.result === 'none' ? '垫抽' : RESULT_LABELS[record.result])}</strong><small>{record.result === 'none' ? `${record.pulls} 抽` : `${record.hitPity} 抽出金`}</small></div><div className="stella-bar-track"><div className={`stella-bar ${tone}`} style={{ width: `${length}%` }}><span>{record.pulls} 抽</span></div></div></div> })}</div> : <div className="stella-empty"><p>记录后这里会显示抽数柱状图</p></div>}</section>

      <section className="stella-card stella-assets-card"><div className="stella-card-heading"><div><span className="page-kicker">ASSET CABINET</span><h2>角色与秘闻素材库</h2></div><span>{assets.length} 张本地素材</span></div><div className="stella-asset-form"><input value={assetName} onChange={event => setAssetName(event.target.value)} placeholder="素材名称，要和记录名称一致" /><select value={assetType} onChange={event => setAssetType(event.target.value)}><option>角色</option><option>秘闻</option></select><button className="btn btn-sm btn-primary" onClick={() => assetInput.current?.click()}><i className="fas fa-image" /> 上传图片</button><input ref={assetInput} type="file" accept="image/*" onChange={readAsset} hidden /></div>{assets.length ? <div className="stella-asset-grid">{assets.map(asset => <div key={asset.id} className="stella-asset"><img src={asset.data} alt={asset.name} /><div><strong>{asset.name}</strong><small>{asset.type}</small></div><button onClick={() => persistAssets(assets.filter(item => item.id !== asset.id))}>×</button></div>)}</div> : <p className="stella-help">把游戏文件里的角色或秘闻头像裁成 PNG/JPG，填入名称后上传。记录名称相同时，柱状图会自动显示对应头像。</p>}</section>

      <section className="stella-card stella-update-card"><div className="stella-card-heading"><div><span className="page-kicker">UPDATE WATCH</span><h2>更新观察与新池占位</h2></div><span className="stella-update-status">{remoteState}</span></div><p className="stella-help">网页会读取公开的星塔旅人活动 JSON，展示版本和活动更新时间。官方公告确认新池名称后，先建立占位，抽卡记录可以立即使用，图片稍后补齐。</p><div className="stella-source-links">{UPDATE_SOURCES.map(source => <a key={source.url} href={source.url} target="_blank" rel="noopener"><i className="fas fa-arrow-up-right-from-square" /> {source.label}</a>)}<button onClick={refreshUpdates}><i className="fas fa-rotate" /> 读取更新</button></div>{remoteUpdate && <div className="stella-remote-update"><strong>{remoteUpdate.versionName || remoteUpdate.version || '当前版本'}</strong><span>活动截止 {remoteUpdate.endTime ? new Date(remoteUpdate.endTime).toLocaleString('zh-CN') : '待更新'}</span><small>{Array.isArray(remoteUpdate.activities) ? `已读取 ${remoteUpdate.activities.length} 个活动` : '暂无活动明细'}</small></div>}<form className="stella-placeholder-form" onSubmit={addBannerPlaceholder}><input value={bannerName} onChange={event => setBannerName(event.target.value)} placeholder="新池名称，如：下一期旅人限时招募" /><select value={bannerType} onChange={event => setBannerType(event.target.value)}><option>角色</option><option>秘闻</option></select><input type="date" value={bannerDate} onChange={event => setBannerDate(event.target.value)} /><button className="btn btn-sm btn-primary">建立占位</button></form>{banners.length ? <div className="stella-banner-list">{banners.map(item => <div key={item.id}><span className="stella-placeholder-dot" /><strong>{item.name}</strong><small>{item.type} · {item.date || '日期待定'} · {item.status}</small><button onClick={() => persistBanners(banners.filter(bannerItem => bannerItem.id !== item.id))}>删除</button></div>)}</div> : <div className="stella-empty"><p>还没有待补充的卡池</p><small>公告出现新池时先填名称，后续再补图。</small></div>}</section>

      <section className="stella-card stella-history-card"><div className="stella-card-heading"><div><span className="page-kicker">HISTORY</span><h2>抽卡记录</h2></div><button className="stella-clear" onClick={clearAll}>清空本地记录</button></div>{stats.records.length ? <div className="stella-table-wrap"><table><thead><tr><th>日期</th><th>卡池</th><th>抽数</th><th>结果</th><th>落点</th><th>名称</th><th /></tr></thead><tbody>{[...stats.records].reverse().map(record => <tr key={record.id}><td>{record.date}</td><td>{record.banner || stats.pool.short}</td><td>{record.pulls}</td><td><span className={`stella-result ${record.result}`}>{RESULT_LABELS[record.result]}</span></td><td>{record.result === 'none' ? '—' : `${record.hitAt} 抽`}</td><td>{record.name || '—'}</td><td><button className="stella-delete" onClick={() => persist(records.filter(item => item.id !== record.id))} aria-label="删除记录">×</button></td></tr>)}</tbody></table></div> : <div className="stella-empty"><i className="fas fa-pen-to-square" /><p>还没有这类卡池的记录</p><small>从上方快速记录开始，或粘贴导入历史抽卡。</small></div>}</section>

      <section className="stella-card stella-rules-card"><div className="stella-card-heading"><div><span className="page-kicker">RULE PRESET</span><h2>国服规则预设</h2></div><i className="fas fa-circle-info" /></div><div className="stella-rules-grid">{POOLS.map(pool => <div key={pool.id}><strong>{pool.short}</strong><p>{pool.pity} 抽五星保底{pool.reward ? `，${pool.reward} 抽有一次当前 UP 领取进度` : ''}。{pool.carry ? '限定角色大保底状态可继承到后续限定角色池。' : '与其他招募类型独立计算。'}</p></div>)}</div><p className="stella-rule-footnote">预设依据公开公告和玩家整理，实际抽取前请以游戏内“卡池详情”为准。数据只保存在当前浏览器，不会上传。</p></section>
    </div>
  )
}
