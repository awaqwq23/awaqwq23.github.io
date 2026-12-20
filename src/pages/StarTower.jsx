import { useEffect, useMemo, useRef, useState } from 'react'
import {
  POOLS,
  RESULT_LABELS,
  createBaseCatalog,
  dateValue,
  fetchLiveCatalog,
  mergeRecords,
  newId,
  normalizeRecord,
  parseStarTowerImport,
  poolById,
  sortRecords,
} from '../utils/starTowerImport'

const STORAGE_KEY = 'awaqwq233-star-tower-gacha-v1'
const ASSET_STORAGE_KEY = 'awaqwq233-star-tower-assets-v1'
const BANNER_STORAGE_KEY = 'awaqwq233-star-tower-banners-v1'
const UPDATE_SOURCES = [
  { label: '国服官网公告', url: 'https://stellasora.yostar.cn/news/' },
  { label: '卡池图鉴（社区整理）', url: 'https://wiki.biligame.com/stellasora/%E5%8D%A1%E6%B1%A0%E5%9B%BE%E9%89%B4' },
]
const EXPORT_TOOLS = [
  {
    name: 'ssgacha（推荐 · 官方记录）',
    desc: '本机读取已登录的国服/外服客户端凭证，零抓包直接拉取官方全量抽卡历史并导出 JSON。',
    url: 'https://github.com/AutumnVN/ssgacha',
  },
  {
    name: 'StellaSoraTracker（国服常用）',
    desc: '游戏内打开招募记录后一键导出归档 JSON，拖入本页会自动翻译成国服中文卡池与角色/秘闻名称。',
    url: 'https://github.com/beichen24a1/StellaSoraTracker',
  },
  {
    name: 'SSGF v1 / 离线分析仪',
    desc: '支持 StellaSora-Gacha-Analyzer 导出的开放标准 SSGF v1 JSON 与 UTF-8 CSV 文件。',
    url: 'https://github.com/Heluowen/StellaSora-Gacha-Analyzer',
  },
]
const UPDATE_API = 'https://starrailassistant.top/api/v1/activity/xtlr.json'

function readRecords() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    return Array.isArray(value) ? value.map(normalizeRecord) : []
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
  const bannerPulls = relevant
    .filter(record => (latestBanner ? record.banner === latestBanner : !record.banner))
    .reduce((sum, record) => sum + record.pulls, 0)

  const fiveStarHits = []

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
    if (record.result === 'up') {
      up += 1
      guaranteed = false
    } else if (record.result === 'off') {
      off += 1
      guaranteed = pool.carry
    }
    fiveStarHits.push({ ...record, hitPity: hit })
    currentPity = record.pulls - record.hitAt
  })

  const avg = fiveStarHits.length
    ? Math.round((fiveStarHits.reduce((sum, item) => sum + item.hitPity, 0) / fiveStarHits.length) * 10) / 10
    : null

  return {
    pool,
    records: relevant,
    fiveStarHits,
    avg,
    totalPulls,
    fiveStars,
    up,
    off,
    currentPity,
    maxPity,
    lastHit,
    guaranteed,
    latestBanner,
    bannerPulls,
  }
}

function rating(pity) {
  if (pity === null) return { label: '还没有五星落点', className: 'neutral', detail: '导入抽卡文件或记录几次结果，就能给出欧非评价。' }
  if (pity <= 20) return { label: '天选之子', className: 'lucky', detail: '20 抽内出五星，属于极欧。' }
  if (pity <= 50) return { label: '欧皇', className: 'lucky', detail: '50 抽内出五星，运气明显高于平均。' }
  if (pity <= 80) return { label: '正常波动', className: 'normal', detail: '落点在常见区间内。' }
  if (pity <= 120) return { label: '非酋预警', className: 'unlucky', detail: '已经进入偏非区间。' }
  return { label: '大非酋', className: 'unlucky', detail: '接近或触发大保底，建议留意资源规划。' }
}

function Stat({ label, value, note }) {
  return <div className="stella-stat"><span>{label}</span><strong>{value}</strong>{note && <small>{note}</small>}</div>
}

export default function StarTower() {
  const [records, setRecords] = useState(readRecords)
  const [assets, setAssets] = useState(() => readStorage(ASSET_STORAGE_KEY, []))
  const [banners, setBanners] = useState(() => readStorage(BANNER_STORAGE_KEY, []))
  const [catalog, setCatalog] = useState(createBaseCatalog)
  const [catalogState, setCatalogState] = useState('内置国服图鉴已就绪')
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
  const [messageTone, setMessageTone] = useState('ok')
  const [isDragging, setIsDragging] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [showGuide, setShowGuide] = useState(true)
  const [historyOnlyFive, setHistoryOnlyFive] = useState(false)
  const [assetType, setAssetType] = useState('角色')
  const [assetName, setAssetName] = useState('')
  const [bannerName, setBannerName] = useState('')
  const [bannerType, setBannerType] = useState('角色')
  const [bannerDate, setBannerDate] = useState('')
  const [remoteUpdate, setRemoteUpdate] = useState(null)
  const [remoteState, setRemoteState] = useState('等待读取')
  const fileInput = useRef(null)
  const assetInput = useRef(null)

  const poolPullTotals = useMemo(() => {
    const totals = Object.fromEntries(POOLS.map(pool => [pool.id, 0]))
    records.forEach(record => {
      if (record.pool in totals) totals[record.pool] += record.pulls
    })
    return totals
  }, [records])

  const detectedUid = useMemo(() => {
    const found = [...records].reverse().find(record => record.uid)
    return found?.uid || ''
  }, [records])

  const stats = useMemo(() => calculate(records, poolId), [records, poolId])
  const evaluation = rating(stats.avg ?? stats.lastHit)
  const progress = stats.pool.pity ? Math.min(100, (stats.currentPity / stats.pool.pity) * 100) : 0
  const rewardProgress = stats.pool.reward ? Math.min(100, (stats.bannerPulls / stats.pool.reward) * 100) : 0

  // 柱状图优先按五星落点展示（含当前垫抽条），没有五星时展示已有抽数段
  const chartRows = useMemo(() => {
    if (stats.fiveStarHits.length) {
      const rows = stats.fiveStarHits.map(item => ({
        id: item.id,
        name: item.name || RESULT_LABELS[item.result],
        pulls: item.hitPity,
        result: item.result,
        banner: item.banner,
        date: item.date,
        isCurrentPity: false,
      }))
      if (stats.currentPity > 0) {
        rows.push({
          id: 'current-pity',
          name: '当前已垫抽',
          pulls: stats.currentPity,
          result: 'none',
          banner: stats.latestBanner,
          date: '',
          isCurrentPity: true,
        })
      }
      return rows
    }
    return stats.records.map(record => ({
      id: record.id,
      name: record.name || '垫抽',
      pulls: record.pulls,
      result: record.result,
      banner: record.banner,
      date: record.date,
      isCurrentPity: false,
    }))
  }, [stats])

  const chartMax = Math.max(1, stats.pool.pity ? Math.min(stats.pool.pity, Math.max(40, ...chartRows.map(r => r.pulls))) : 1, ...chartRows.map(r => r.pulls))

  const visibleHistory = useMemo(() => {
    const ordered = [...stats.records].reverse()
    return historyOnlyFive ? ordered.filter(record => record.result !== 'none') : ordered
  }, [stats.records, historyOnlyFive])

  useEffect(() => {
    refreshUpdates()
    syncCatalog(true)
  }, [])

  function notify(text, tone = 'ok') {
    setMessage(text)
    setMessageTone(tone)
  }

  function persist(next) { setRecords(next); localStorage.setItem(STORAGE_KEY, JSON.stringify(next)) }
  function persistAssets(next) { setAssets(next); localStorage.setItem(ASSET_STORAGE_KEY, JSON.stringify(next)) }
  function persistBanners(next) { setBanners(next); localStorage.setItem(BANNER_STORAGE_KEY, JSON.stringify(next)) }

  async function syncCatalog(silent = false) {
    if (!silent) setCatalogState('正在同步最新国服图鉴...')
    try {
      const next = await fetchLiveCatalog()
      setCatalog(next)
      setCatalogState(`国服图鉴已同步（${Object.keys(next.items).length} 五星 · ${Object.keys(next.banners).length} 卡池）`)
    } catch {
      const base = createBaseCatalog()
      setCatalogState(`已启用内置国服图鉴（${Object.keys(base.items).length} 五星 · ${Object.keys(base.banners).length} 卡池）`)
    }
  }

  function addRecord(event) {
    event.preventDefault()
    const count = Math.max(1, Number(pulls) || 1)
    const normalized = normalizeRecord({
      date,
      banner,
      pool: poolId,
      pulls: count,
      result,
      hitAt: result === 'none' ? 0 : hitAt,
      name,
      note,
    })
    persist([...records, normalized])
    notify(`已记录 ${count} 抽`)
    setName('')
    setNote('')
  }

  function applyImportEntries(entries) {
    let working = records
    let totalAdded = 0
    let totalSkipped = 0
    const formats = new Set()
    const uids = new Set()
    const addedByPool = {}

    entries.forEach(parsed => {
      formats.add(parsed.formatLabel)
      if (parsed.uid) uids.add(parsed.uid)
      const merged = mergeRecords(working, parsed.records)
      working = merged.records
      totalAdded += merged.added
      totalSkipped += merged.skipped
      parsed.records.forEach(item => {
        addedByPool[item.pool] = (addedByPool[item.pool] || 0) + item.pulls
      })
    })

    persist(working)
    // 如果当前池为空而其他池有新导入数据，自动切换到新导入抽数最多的池
    const topPool = Object.entries(addedByPool).sort((a, b) => b[1] - a[1])[0]?.[0]
    if (topPool && !addedByPool[poolId]) {
      setPoolId(topPool)
    }

    const formatHint = [...formats].join(' / ')
    const uidHint = uids.size ? ` · UID ${[...uids].join(', ')}` : ''
    notify(`已识别「${formatHint}」${uidHint}：新增 ${totalAdded} 条分段，跳过重复 ${totalSkipped} 条`)
  }

  function importRecords(text = importText, fileName = '') {
    try {
      const parsed = parseStarTowerImport(text, { fileName, catalog })
      if (!parsed.records.length) throw new Error('没有识别到有效记录')
      applyImportEntries([parsed])
      setImportText('')
    } catch (error) {
      notify(`导入失败：${error.message}`, 'error')
    }
  }

  async function importFileList(fileList) {
    const files = Array.from(fileList || [])
    if (!files.length) return
    const parsedEntries = []
    const errors = []

    for (const file of files) {
      try {
        const text = await file.text()
        const parsed = parseStarTowerImport(text, { fileName: file.name, catalog })
        if (!parsed.records.length) {
          errors.push(`${file.name}：未包含有效抽卡记录`)
        } else {
          parsedEntries.push(parsed)
        }
      } catch (error) {
        errors.push(`${file.name}：${error.message}`)
      }
    }

    if (parsedEntries.length) {
      applyImportEntries(parsedEntries)
      if (errors.length) {
        notify(`部分文件已导入，但有提示：${errors.join('；')}`, 'warn')
      }
    } else if (errors.length) {
      notify(errors.join('；'), 'error')
    }
  }

  function readFile(event) {
    importFileList(event.target.files)
    event.target.value = ''
  }

  function handleDrop(event) {
    event.preventDefault()
    setIsDragging(false)
    importFileList(event.dataTransfer?.files)
  }

  function readAsset(event) {
    const file = event.target.files?.[0]
    if (!file || !file.type.startsWith('image/')) {
      notify('请选择 PNG、JPG、WEBP 或 GIF 图片', 'error')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const item = { id: newId(), name: assetName.trim() || file.name.replace(/\.[^.]+$/, ''), type: assetType, data: String(reader.result || '') }
      persistAssets([...assets, item])
      setAssetName('')
      notify(`已保存 ${item.type} 素材：${item.name}`)
    }
    reader.readAsDataURL(file)
    event.target.value = ''
  }

  function addBannerPlaceholder(event) {
    event.preventDefault()
    if (!bannerName.trim()) {
      notify('先填写新卡池名称', 'error')
      return
    }
    const item = { id: newId(), name: bannerName.trim(), type: bannerType, date: bannerDate, status: '待补图' }
    persistBanners([...banners, item])
    setBannerName('')
    setBannerDate('')
    notify(`已建立占位：${item.name}`)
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
      notify('已读取剪贴板，请确认内容后点击「导入记录」')
    } catch (error) {
      notify(`读取剪贴板失败：${error.message}`, 'error')
    }
  }

  function exportRecords() {
    const payload = JSON.stringify({
      app: '星塔旅人抽卡分析器',
      version: 2,
      uid: detectedUid || undefined,
      exportedAt: new Date().toISOString(),
      records,
    }, null, 2)
    const url = URL.createObjectURL(new Blob([payload], { type: 'application/json;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `星塔旅人抽卡记录-${dateValue()}.json`
    link.click()
    URL.revokeObjectURL(url)
    notify(`已导出 ${records.length} 条记录`)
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
    context.fillText(`${stats.pool.label}${detectedUid ? `  |  UID ${detectedUid}` : ''}  |  导出时间 ${dateValue()}`, 62, 122)
    const cards = [
      ['累计抽数', `${stats.totalPulls}`],
      ['五星次数', `${stats.fiveStars}`],
      ['平均出金', stats.avg === null ? '—' : `${stats.avg} 抽`],
      ['当前垫抽', `${stats.currentPity} / ${stats.pool.pity}`],
    ]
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
    context.fillText(`五星出金分布 · ${evaluation.label}`, 60, 395)
    exportRows.forEach((record, index) => {
      const y = 438 + index * 39
      const tone = record.isCurrentPity
        ? '#64748b'
        : record.result !== 'none' && record.pulls <= 50
          ? '#14b8a6'
          : record.result !== 'none' && record.pulls > 80
            ? '#ec4899'
            : '#3b82f6'
      const width = Math.max(54, (record.pulls / chartMax) * 920)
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
      const tag = record.result === 'off' ? ' [歪]' : record.result === 'up' ? ' [UP]' : ''
      context.fillText(`${record.name}${tag}`, avatar ? 98 : 60, y + 19)
      context.fillStyle = '#ffffff'
      context.font = '700 14px "Microsoft YaHei", sans-serif'
      context.fillText(`${record.pulls} 抽`, 365, y + 18)
    })
    context.fillStyle = '#64748b'
    context.font = '500 15px "Microsoft YaHei", sans-serif'
    context.fillText('分析结果依据已导入/记录数据与当前规则预设生成，数据仅保存于本地浏览器', 60, 850)
    canvas.toBlob(blob => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `星塔旅人分析-${poolId}-${dateValue()}.png`
      link.click()
      URL.revokeObjectURL(url)
      notify('已导出分析图片')
    }, 'image/png')
  }

  function clearAll() {
    if (!window.confirm('确定清空本地抽卡记录吗？此操作不可恢复。')) return
    persist([])
    notify('记录已清空')
  }

  return (
    <div className="page stella-page">
      <section className="stella-hero">
        <div>
          <span className="page-kicker">STELLA SORA · CN GACHA LOG</span>
          <h1><span>星塔旅人</span> 抽卡分析器</h1>
          <p>支持直接拖入 ssgacha、StellaSoraTracker 归档、SSGF v1 与 CSV 文件，自动翻译国服中文卡池与角色/秘闻名称，统计 160/120 双轨保底与欧非分布。</p>
        </div>
        <div className="stella-hero-mark">✦</div>
      </section>

      <section className="stella-card stella-drop-card">
        <div className="stella-card-heading">
          <div>
            <span className="page-kicker">ONE-STEP IMPORT</span>
            <h2>快速读取抽卡文件</h2>
          </div>
          <div className="stella-catalog-pill">
            <span>{catalogState}</span>
            <button type="button" onClick={() => syncCatalog(false)} title="重新拉取公开国服图鉴">
              <i className="fas fa-rotate" />
            </button>
          </div>
        </div>

        <div
          className={`stella-dropzone${isDragging ? ' dragging' : ''}`}
          onDragOver={event => { event.preventDefault(); setIsDragging(true) }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInput.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); fileInput.current?.click() } }}
        >
          <i className="fas fa-file-arrow-up" />
          <strong>点击选择或拖入星塔旅人抽卡文件（支持多选）</strong>
          <small>自动识别：ssgacha 官方导出 JSON · StellaSoraTracker / 归档 JSON · SSGF v1 JSON · CSV · 本页备份</small>
          {detectedUid && <span className="stella-uid-badge">当前已识别 UID：{detectedUid}</span>}
        </div>
        <input ref={fileInput} type="file" accept=".json,.csv,.txt,application/json,text/csv,text/plain" multiple onChange={readFile} hidden />

        <div className="stella-import-toolbar">
          <button type="button" className="btn btn-sm btn-primary" onClick={() => fileInput.current?.click()}><i className="fas fa-folder-open" /> 选择抽卡文件</button>
          <button type="button" className="btn btn-sm btn-outline" onClick={readClipboard}><i className="fas fa-clipboard" /> 读取剪贴板</button>
          <button type="button" className="btn btn-sm btn-outline" onClick={() => setShowImport(value => !value)}><i className="fas fa-paste" /> 粘贴文本 / JSON</button>
          <button type="button" className="btn btn-sm btn-outline" onClick={exportRecords}><i className="fas fa-download" /> 导出备份</button>
          <button type="button" className="btn btn-sm btn-outline" onClick={exportImage}><i className="fas fa-image" /> 导出分析图</button>
          <button type="button" className="btn btn-sm btn-outline" onClick={() => setShowGuide(value => !value)}><i className="fas fa-circle-question" /> {showGuide ? '收起获取教程' : '如何读取官方记录'}</button>
        </div>

        {showImport && (
          <div className="stella-import-box">
            <textarea
              rows="5"
              value={importText}
              onChange={event => setImportText(event.target.value)}
              placeholder={'可直接粘贴 ssgacha JSON、StellaSoraTracker 归档 JSON、SSGF v1 JSON 或 CSV：\n日期,池子ID,抽数,结果,出金位置,名称,卡池名称,备注\n2026-12-20,limited-character,10,up,7,枫,盏影茜红浮笑靥,'}
            />
            <p>导入时会自动识别格式、翻译卡池与五星名称，并按精确批次指纹自动去重，重复导入不会叠加。</p>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => importRecords()}>解析并导入</button>
          </div>
        )}

        {showGuide && (
          <div className="stella-guide">
            <div className="stella-guide-head">
              <strong>怎么最快拿到官方抽卡记录？</strong>
              <small>游戏客户端不在本地保存明文抽卡文件，且官方游戏服（nova.yostar.cn）采用加密 Protobuf 协议不支持浏览器跨域直连；因此最快且最安全的方式是在本机导出 JSON 后直接拖入上方。</small>
            </div>
            <div className="stella-tool-grid">
              {EXPORT_TOOLS.map(tool => (
                <a key={tool.url} href={tool.url} target="_blank" rel="noopener" className="stella-tool-card">
                  <strong>{tool.name} <i className="fas fa-arrow-up-right-from-square" /></strong>
                  <span>{tool.desc}</span>
                </a>
              ))}
            </div>
            <small>安全提示：不要把悠星账号密码或本地 <code>sdk_cn_official_userinfo</code> 登录 Token 交给任何第三方网页；本页纯前端本地运行，绝不上传你的记录或凭证。</small>
          </div>
        )}

        {message && <div className={`stella-message ${messageTone}`} role="status">{message}</div>}
      </section>

      <section className="stella-pool-tabs" aria-label="选择卡池">
        {POOLS.map(pool => (
          <button key={pool.id} className={pool.id === poolId ? 'active' : ''} onClick={() => setPoolId(pool.id)}>
            <span>{pool.short}</span>
            <small>{pool.type} · {poolPullTotals[pool.id]} 抽</small>
          </button>
        ))}
      </section>

      <section className="stella-rule-strip">
        <div><i className="fas fa-shield-heart" /><span>{stats.pool.label}</span></div>
        <div><strong>{stats.pool.pity}</strong><small>五星大保底</small></div>
        {stats.pool.reward && <div><strong>{stats.pool.reward}</strong><small>当前池奖励进度</small></div>}
        <div><strong>{stats.pool.carry ? '继承' : '独立'}</strong><small>保底状态</small></div>
        <span className="stella-rule-note">{stats.pool.share}</span>
      </section>

      <section className="stella-overview-grid">
        <Stat label="累计抽数" value={stats.totalPulls} note="当前选择的池子" />
        <Stat
          label="五星次数"
          value={stats.fiveStars}
          note={stats.pool.id.startsWith('limited-') ? `UP ${stats.up} · 歪 ${stats.off}` : '常驻五星汇总'}
        />
        <Stat label="平均出金" value={stats.avg === null ? '—' : `${stats.avg} 抽`} note="按已记录五星计算" />
        <Stat label="当前垫抽" value={`${stats.currentPity} 抽`} note={`距离大保底还差 ${Math.max(0, stats.pool.pity - stats.currentPity)} 抽`} />
      </section>

      <section className="stella-analysis-grid">
        <article className="stella-card stella-pity-card">
          <div className="stella-card-heading">
            <div><span className="page-kicker">PITY STATUS</span><h2>当前保底</h2></div>
            <strong>{stats.currentPity} / {stats.pool.pity}</strong>
          </div>
          <div className="stella-progress"><span style={{ width: `${progress}%` }} /></div>
          <div className="stella-pity-meta">
            <span>最近五星：{stats.lastHit === null ? '暂无' : `${stats.lastHit} 抽`}</span>
            <span>{stats.guaranteed ? '下个五星必为 UP' : '当前没有记录到必 UP 状态'}</span>
          </div>
          {stats.pool.reward && (
            <div className="stella-reward">
              <div>
                <span>当前池 120 抽奖励{stats.latestBanner ? `（${stats.latestBanner}）` : ''}</span>
                <strong>{stats.bannerPulls} / {stats.pool.reward}</strong>
              </div>
              <div className="stella-progress thin"><span style={{ width: `${rewardProgress}%` }} /></div>
              <small>为避免跨池误算，导入文件会自动带上卡池名；手动记录时请给不同卡池填写不同的“卡池名称”。</small>
            </div>
          )}
        </article>
        <article className={`stella-card stella-rating-card ${evaluation.className}`}>
          <span className="page-kicker">LUCK METER</span>
          <div className="stella-rating-icon">{evaluation.className === 'lucky' ? '✦' : evaluation.className === 'unlucky' ? '…' : '○'}</div>
          <h2>{evaluation.label}</h2>
          <p>{evaluation.detail}</p>
          <small>评价依据当前池平均出金抽数（或最近一次落点），不代表概率预测。</small>
        </article>
      </section>

      <section className="stella-card stella-chart-card">
        <div className="stella-card-heading">
          <div>
            <span className="page-kicker">LUCK BARS</span>
            <h2>{stats.fiveStarHits.length ? '五星出金抽数分布' : '抽数长度与欧非标注'}</h2>
          </div>
          <span className="stella-chart-legend"><i className="lucky" />欧 <i className="normal" />正常 <i className="unlucky" />非</span>
        </div>
        {chartRows.length ? (
          <div className="stella-bars">
            {chartRows.map((record, index) => {
              const length = Math.max(10, Math.min(100, (record.pulls / chartMax) * 100))
              const tone = record.isCurrentPity
                ? 'pity'
                : record.result !== 'none' && record.pulls <= 50
                  ? 'lucky'
                  : record.result !== 'none' && record.pulls > 80
                    ? 'unlucky'
                    : 'normal'
              const asset = assets.find(item => item.name === record.name)
              const subLabel = record.isCurrentPity
                ? '进行中'
                : record.result === 'off'
                  ? `歪 · ${record.date || ''}`
                  : record.result === 'up'
                    ? `UP · ${record.date || ''}`
                    : record.date || `${record.pulls} 抽`
              return (
                <div className="stella-bar-row" key={record.id}>
                  <div className="stella-bar-label">
                    {asset ? <img src={asset.data} alt="" /> : <span>{record.isCurrentPity ? '…' : index + 1}</span>}
                    <strong>{record.name}</strong>
                    <small>{subLabel}</small>
                  </div>
                  <div className="stella-bar-track">
                    <div className={`stella-bar ${tone}`} style={{ width: `${length}%` }}>
                      <span>{record.pulls} 抽</span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="stella-empty"><p>导入抽卡文件或记录后，这里会显示五星出金柱状图</p></div>
        )}
      </section>

      <section className="stella-workbench">
        <article className="stella-card stella-form-card">
          <div className="stella-card-heading">
            <div><span className="page-kicker">QUICK LOG</span><h2>手动补充抽数</h2></div>
            <span className="stella-live-dot">本地保存</span>
          </div>
          <form onSubmit={addRecord}>
            <div className="stella-form-grid">
              <label>日期<input type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
              <label>卡池名称<input value={banner} onChange={event => setBanner(event.target.value)} placeholder="如：盏影茜红浮笑靥" /></label>
              <label>本次抽数<input type="number" min="1" max="999" value={pulls} onChange={event => setPulls(event.target.value)} /></label>
              <label>
                结果
                <select value={result} onChange={event => setResult(event.target.value)}>
                  <option value="none">这段没有出五星</option>
                  {poolId.startsWith('limited-') ? (
                    <>
                      <option value="up">出了 UP 五星</option>
                      <option value="off">出了歪五星</option>
                    </>
                  ) : (
                    <option value="five">出了常驻五星</option>
                  )}
                </select>
              </label>
              {result !== 'none' && <label>第几抽出五星<input type="number" min="1" max={pulls || 1} value={hitAt} onChange={event => setHitAt(event.target.value)} /></label>}
              <label>角色 / 秘闻名称<input value={name} onChange={event => setName(event.target.value)} placeholder="如：枫、千都世、乐在其中" /></label>
            </div>
            <label>备注<textarea rows="2" value={note} onChange={event => setNote(event.target.value)} placeholder="例如：十连第 7 抽出金" /></label>
            <div className="stella-form-actions">
              <button className="btn btn-primary" type="submit"><i className="fas fa-plus" /> 记录这段抽数</button>
            </div>
          </form>
        </article>
      </section>

      <section className="stella-card stella-assets-card">
        <div className="stella-card-heading">
          <div><span className="page-kicker">ASSET CABINET</span><h2>角色与秘闻素材库</h2></div>
          <span>{assets.length} 张本地素材</span>
        </div>
        <div className="stella-asset-form">
          <input value={assetName} onChange={event => setAssetName(event.target.value)} placeholder="素材名称，要和记录名称一致（如：枫）" />
          <select value={assetType} onChange={event => setAssetType(event.target.value)}><option>角色</option><option>秘闻</option></select>
          <button className="btn btn-sm btn-primary" onClick={() => assetInput.current?.click()}><i className="fas fa-image" /> 上传图片</button>
          <input ref={assetInput} type="file" accept="image/*" onChange={readAsset} hidden />
        </div>
        {assets.length ? (
          <div className="stella-asset-grid">
            {assets.map(asset => (
              <div key={asset.id} className="stella-asset">
                <img src={asset.data} alt={asset.name} />
                <div><strong>{asset.name}</strong><small>{asset.type}</small></div>
                <button onClick={() => persistAssets(assets.filter(item => item.id !== asset.id))}>×</button>
              </div>
            ))}
          </div>
        ) : (
          <p className="stella-help">把游戏文件里的角色或秘闻头像裁成 PNG/JPG，填入名称后上传。记录名称相同时，柱状图和导出 PNG 会自动显示对应头像。</p>
        )}
      </section>

      <section className="stella-card stella-update-card">
        <div className="stella-card-heading">
          <div><span className="page-kicker">UPDATE WATCH</span><h2>更新观察与新池占位</h2></div>
          <span className="stella-update-status">{remoteState}</span>
        </div>
        <p className="stella-help">网页会读取公开的星塔旅人活动 JSON，展示版本和活动更新时间。官方公告确认新池名称后，先建立占位，抽卡记录可以立即使用，图片稍后补齐。</p>
        <div className="stella-source-links">
          {UPDATE_SOURCES.map(source => (
            <a key={source.url} href={source.url} target="_blank" rel="noopener">
              <i className="fas fa-arrow-up-right-from-square" /> {source.label}
            </a>
          ))}
          <button onClick={refreshUpdates}><i className="fas fa-rotate" /> 读取更新</button>
        </div>
        {remoteUpdate && (
          <div className="stella-remote-update">
            <strong>{remoteUpdate.versionName || remoteUpdate.version || '当前版本'}</strong>
            <span>活动截止 {remoteUpdate.endTime ? new Date(remoteUpdate.endTime).toLocaleString('zh-CN') : '待更新'}</span>
            <small>{Array.isArray(remoteUpdate.activities) ? `已读取 ${remoteUpdate.activities.length} 个活动` : '暂无活动明细'}</small>
          </div>
        )}
        <form className="stella-placeholder-form" onSubmit={addBannerPlaceholder}>
          <input value={bannerName} onChange={event => setBannerName(event.target.value)} placeholder="新池名称，如：下一期旅人限时招募" />
          <select value={bannerType} onChange={event => setBannerType(event.target.value)}><option>角色</option><option>秘闻</option></select>
          <input type="date" value={bannerDate} onChange={event => setBannerDate(event.target.value)} />
          <button className="btn btn-sm btn-primary">建立占位</button>
        </form>
        {banners.length ? (
          <div className="stella-banner-list">
            {banners.map(item => (
              <div key={item.id}>
                <span className="stella-placeholder-dot" />
                <strong>{item.name}</strong>
                <small>{item.type} · {item.date || '日期待定'} · {item.status}</small>
                <button onClick={() => persistBanners(banners.filter(bannerItem => bannerItem.id !== item.id))}>删除</button>
              </div>
            ))}
          </div>
        ) : (
          <div className="stella-empty"><p>还没有待补充的卡池</p><small>公告出现新池时先填名称，后续再补图。</small></div>
        )}
      </section>

      <section className="stella-card stella-history-card">
        <div className="stella-card-heading">
          <div><span className="page-kicker">HISTORY</span><h2>抽卡记录明细</h2></div>
          <div className="stella-history-controls">
            <label className="stella-filter-toggle">
              <input type="checkbox" checked={historyOnlyFive} onChange={event => setHistoryOnlyFive(event.target.checked)} />
              仅看五星
            </label>
            <button className="stella-clear" onClick={clearAll}>清空本地记录</button>
          </div>
        </div>
        {visibleHistory.length ? (
          <div className="stella-table-wrap">
            <table>
              <thead><tr><th>日期</th><th>卡池</th><th>抽数</th><th>结果</th><th>落点</th><th>名称</th><th /></tr></thead>
              <tbody>
                {visibleHistory.map(record => (
                  <tr key={record.id}>
                    <td>{record.date}</td>
                    <td>{record.banner || stats.pool.short}</td>
                    <td>{record.pulls}</td>
                    <td><span className={`stella-result ${record.result}`}>{RESULT_LABELS[record.result] || record.result}</span></td>
                    <td>{record.result === 'none' ? '—' : `${record.hitAt} 抽`}</td>
                    <td>{record.name || '—'}</td>
                    <td><button className="stella-delete" onClick={() => persist(records.filter(item => item.id !== record.id))} aria-label="删除记录">×</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="stella-empty">
            <i className="fas fa-pen-to-square" />
            <p>{stats.records.length ? '当前筛选下暂无五星记录' : '还没有这类卡池的记录'}</p>
            <small>可在页面顶部直接拖入抽卡文件，或在下方手动补充记录。</small>
          </div>
        )}
      </section>

      <section className="stella-card stella-rules-card">
        <div className="stella-card-heading">
          <div><span className="page-kicker">RULE PRESET</span><h2>国服规则预设</h2></div>
          <i className="fas fa-circle-info" />
        </div>
        <div className="stella-rules-grid">
          {POOLS.map(pool => (
            <div key={pool.id}>
              <strong>{pool.short}</strong>
              <p>{pool.pity} 抽五星保底{pool.reward ? `，${pool.reward} 抽有一次当前 UP 领取进度` : ''}。{pool.carry ? '限定角色大保底状态可继承到后续限定角色池。' : '与其他招募类型独立计算。'}</p>
            </div>
          ))}
        </div>
        <p className="stella-rule-footnote">预设依据公开公告和玩家整理，实际抽取前请以游戏内“卡池详情”为准。数据只保存在当前浏览器，不会上传。</p>
      </section>
    </div>
  )
}
