import {
  CN_BANNERS,
  EN_TO_ZH_NAME,
  FIVE_STAR_ITEMS,
  NON_GACHA_ITEM_IDS,
  REMOTE_CATALOG_URLS,
} from '../data/starTowerCatalog.js'

export const POOLS = [
  { id: 'limited-character', short: '限定角色', label: '旅人限时招募（角色）', type: '角色', pity: 160, reward: 120, share: '五星中 UP 约 60%', carry: true },
  { id: 'limited-secret', short: '限定秘闻', label: '秘闻限时招募（秘闻）', type: '秘闻', pity: 120, reward: 120, share: '五星中 UP 约 75%', carry: false },
  { id: 'permanent-character', short: '常驻角色', label: '旅人常驻招募（普通角色池）', type: '角色', pity: 160, reward: null, share: '常驻池，按游戏内详情为准', carry: false },
  { id: 'permanent-secret', short: '常驻秘闻', label: '秘闻常驻招募（普通秘闻池）', type: '秘闻', pity: 120, reward: null, share: '常驻池，按游戏内详情为准', carry: false },
]

export const RESULT_LABELS = {
  none: '未出五星',
  up: 'UP 五星',
  off: '歪五星',
  five: '常驻五星',
}

export function newId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function dateValue(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function poolById(id) {
  return POOLS.find(pool => pool.id === id) || POOLS[0]
}

export function resultValue(value) {
  const text = String(value || '').trim().toLowerCase()
  if (['up', 'up五星', 'up5', '中', '当期', 'true', '1'].includes(text)) return 'up'
  if (['off', '歪', '歪五星', '歪5'].includes(text)) return 'off'
  if (['five', '5', '5星', '五星', 'ssr', '常驻五星'].includes(text)) return 'five'
  return 'none'
}

export function normalizeRecord(item) {
  const pulls = Math.max(1, Number(item.pulls || item.count || 1) || 1)
  const pool = POOLS.some(entry => entry.id === item.pool) ? item.pool : 'limited-character'
  let result = resultValue(item.result || item.outcome)
  if (result === 'five' && pool.startsWith('limited-')) result = 'off'
  const hitAt = result === 'none' ? 0 : Math.min(pulls, Math.max(1, Number(item.hitAt || item.hit_at || pulls) || pulls))
  const record = {
    id: item.id || newId(),
    date: String(item.date || dateValue()).slice(0, 10),
    banner: String(item.banner || item.poolName || '').trim(),
    pool,
    pulls,
    result,
    hitAt,
    name: String(item.name || item.item || '').trim(),
    note: String(item.note || '').trim(),
    createdAt: Number(item.createdAt) || Date.now(),
  }
  if (item.sourceKey) record.sourceKey = String(item.sourceKey)
  if (item.uid) record.uid = String(item.uid)
  return record
}

export function recordKey(record) {
  if (record.sourceKey) return `src|${record.sourceKey}`
  return [
    record.date,
    record.pool,
    record.banner,
    record.pulls,
    record.result,
    record.hitAt,
    record.name,
    record.note,
  ].join('|')
}

export function mergeRecords(existing, incoming) {
  const seen = new Set(existing.map(recordKey))
  const appended = incoming.filter(record => {
    const key = recordKey(record)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return {
    records: [...existing, ...appended],
    added: appended.length,
    skipped: incoming.length - appended.length,
  }
}

export function sortRecords(records) {
  return [...records].sort((a, b) => {
    const dateCmp = String(a.date || '').localeCompare(String(b.date || ''))
    if (dateCmp !== 0) return dateCmp
    return (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0)
  })
}

export function createBaseCatalog() {
  return {
    items: { ...FIVE_STAR_ITEMS },
    banners: { ...CN_BANNERS },
    enToZh: { ...EN_TO_ZH_NAME },
  }
}

async function fetchJsonWithFallback(urls) {
  let lastError = null
  for (const url of urls) {
    try {
      const response = await fetch(url, { headers: { Accept: 'application/json' } })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return await response.json()
    } catch (error) {
      lastError = error
    }
  }
  throw lastError || new Error('无法拉取公开卡池字典')
}

export async function fetchLiveCatalog() {
  const [binGacha, zhGacha, gachaExtra, itemsEn, itemsZh] = await Promise.all([
    fetchJsonWithFallback(REMOTE_CATALOG_URLS.binGacha),
    fetchJsonWithFallback(REMOTE_CATALOG_URLS.zhGacha),
    fetchJsonWithFallback(REMOTE_CATALOG_URLS.gachaExtra),
    fetchJsonWithFallback(REMOTE_CATALOG_URLS.itemsEn),
    fetchJsonWithFallback(REMOTE_CATALOG_URLS.itemsZh),
  ])

  const catalog = createBaseCatalog()

  Object.entries(itemsEn || {}).forEach(([idStr, val]) => {
    if (!val || val.rarity !== 'SSR') return
    if (val.type !== 'Char' && val.type !== 'Disc') return
    const zhName = itemsZh?.[`Item.${idStr}.1`] || val.name || `#${idStr}`
    catalog.items[idStr] = {
      name: zhName,
      en: val.name || '',
      type: val.type === 'Disc' ? '秘闻' : '角色',
    }
    if (val.name) catalog.enToZh[String(val.name).toLowerCase()] = zhName
  })

  Object.entries(binGacha || {}).forEach(([gid, info]) => {
    if (!info) return
    const zhName = zhGacha?.[info.Name] || catalog.banners[gid]?.name || `卡池 #${gid}`
    const extra = gachaExtra?.[gid]
    const upIds = Array.isArray(extra?.rateUp5Star) && extra.rateUp5Star.length
      ? extra.rateUp5Star.map(entry => Number(entry.id)).filter(Boolean)
      : info.GuaranteeTid
        ? [Number(info.GuaranteeTid)]
        : catalog.banners[gid]?.upIds
    catalog.banners[gid] = {
      name: zhName,
      storageId: Number(info.StorageId) || catalog.banners[gid]?.storageId || 1,
      ...(upIds?.length ? { upIds } : {}),
      ...(info.StartTime ? { start: String(info.StartTime).slice(0, 10) } : {}),
      ...(info.EndTime ? { end: String(info.EndTime).slice(0, 10) } : {}),
    }
  })

  return catalog
}

function mapPoolId({ storageId, categoryKey, bannerId, poolType, typeHint, ids = [] }) {
  const rawPool = String(poolType || '').trim().toLowerCase()
  if (POOLS.some(pool => pool.id === rawPool)) return rawPool
  if (['character_limited', 'traveler_limited', 'limited_character', 'char_up', 'characterupcardpool', '旅人限时招募', '限定角色'].includes(rawPool)) {
    return 'limited-character'
  }
  if (['disc_limited', 'secret_limited', 'limited_secret', 'disc_up', 'discupcardpool', '秘闻限时招募', '秘纹限时招募', '限定秘闻', '限定秘纹'].includes(rawPool)) {
    return 'limited-secret'
  }
  if (['character_standard', 'traveler_standard', 'permanent_character', 'standard_character', 'charactercardpool', 'beginner', 'beginnercardpool', '旅人常驻招募', '常驻角色', '新手池'].includes(rawPool)) {
    return 'permanent-character'
  }
  if (['disc_standard', 'secret_standard', 'permanent_secret', 'standard_secret', 'disccardpool', '秘闻常驻招募', '秘纹常驻招募', '常驻秘闻', '常驻秘纹'].includes(rawPool)) {
    return 'permanent-secret'
  }
  if (['anniversary', 'anniversary_selected', 'charactercardrewardpool', '周年特选', '周年特选招募'].includes(rawPool)) {
    return 'limited-character'
  }

  const keyNum = Number(storageId || categoryKey || 0)
  if (keyNum === 1 || keyNum === 6) return 'limited-character'
  if (keyNum === 2 || keyNum === 5) return 'permanent-character'
  if (keyNum === 3) return 'limited-secret'
  if (keyNum === 4) return 'permanent-secret'

  const gid = Number(bannerId || 0)
  if (gid === 1 || gid === 5) return 'permanent-character'
  if (gid === 2) return 'permanent-secret'
  if (gid === 1001 || (gid >= 10000 && gid < 20000)) return 'limited-character'
  if (gid >= 20000 && gid < 30000) return 'limited-secret'

  const hint = String(typeHint || '').toLowerCase()
  if (hint.includes('disc') || hint.includes('秘闻') || hint.includes('秘纹')) return 'limited-secret'
  if (hint.includes('char') || hint.includes('traveler') || hint.includes('角色') || hint.includes('旅人')) return 'limited-character'

  let discs = 0
  let travelers = 0
  ids.forEach(rawId => {
    const num = Number(rawId)
    if (!num || NON_GACHA_ITEM_IDS.has(num)) return
    if (num >= 200000) discs += 1
    else if (num > 0) travelers += 1
  })
  return discs > travelers ? 'limited-secret' : 'limited-character'
}

function translateName(name, id, catalog) {
  if (id !== undefined && id !== null && catalog.items[String(id)]?.name) {
    return catalog.items[String(id)].name
  }
  const raw = String(name || '').trim()
  if (!raw) return ''
  return catalog.enToZh[raw.toLowerCase()] || raw
}

function formatDateFromUnix(sec) {
  const ms = sec > 1e12 ? sec : sec * 1000
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return dateValue()
  return dateValue(date)
}

function formatDateTimeNote(sec) {
  const ms = sec > 1e12 ? sec : sec * 1000
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return ''
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  const ss = String(date.getSeconds()).padStart(2, '0')
  return `${hh}:${mm}:${ss}`
}

function splitPullBatchToSegments({
  pullsList,
  pool,
  banner,
  timestampSec,
  uid,
  sourcePrefix,
  batchKey,
}) {
  if (!pullsList.length) return []
  const tsMs = timestampSec > 1e12 ? Math.floor(timestampSec) : Math.floor(timestampSec * 1000)
  const date = formatDateFromUnix(timestampSec)
  const timeStr = formatDateTimeNote(timestampSec)
  const fiveIndices = []
  pullsList.forEach((entry, index) => {
    if (entry.isFiveStar) fiveIndices.push(index)
  })

  // 没有五星：保留为整段垫抽
  if (!fiveIndices.length) {
    return [
      normalizeRecord({
        date,
        pool,
        banner,
        pulls: pullsList.length,
        result: 'none',
        hitAt: 0,
        name: '',
        note: timeStr ? `导入 ${timeStr}` : '',
        createdAt: tsMs,
        sourceKey: `${sourcePrefix}:${batchKey}:0`,
        uid,
      }),
    ]
  }

  // 只有一个五星：整段保留，精确记录 hitAt
  if (fiveIndices.length === 1) {
    const idx = fiveIndices[0]
    const hit = pullsList[idx]
    return [
      normalizeRecord({
        date,
        pool,
        banner,
        pulls: pullsList.length,
        result: hit.result,
        hitAt: idx + 1,
        name: hit.name,
        note: timeStr ? `导入 ${timeStr}` : '',
        createdAt: tsMs,
        sourceKey: `${sourcePrefix}:${batchKey}:0`,
        uid,
      }),
    ]
  }

  // 同批多黄（双黄/三黄）：拆分为连续小段，保证每个五星的落点、名称和尾段垫抽全部精准
  const segments = []
  let cursor = 0
  fiveIndices.forEach((idx, segOrder) => {
    const hit = pullsList[idx]
    const count = idx - cursor + 1
    segments.push(
      normalizeRecord({
        date,
        pool,
        banner,
        pulls: count,
        result: hit.result,
        hitAt: count,
        name: hit.name,
        note: `${timeStr ? `导入 ${timeStr} · ` : ''}同批多黄 ${segOrder + 1}/${fiveIndices.length}`,
        createdAt: tsMs + segOrder,
        sourceKey: `${sourcePrefix}:${batchKey}:${segOrder}`,
        uid,
      }),
    )
    cursor = idx + 1
  })
  if (cursor < pullsList.length) {
    segments.push(
      normalizeRecord({
        date,
        pool,
        banner,
        pulls: pullsList.length - cursor,
        result: 'none',
        hitAt: 0,
        name: '',
        note: `${timeStr ? `导入 ${timeStr} · ` : ''}同批尾段垫抽`,
        createdAt: tsMs + fiveIndices.length,
        sourceKey: `${sourcePrefix}:${batchKey}:tail`,
        uid,
      }),
    )
  }
  return segments
}

function isYostarCredentialObject(data, fileName = '') {
  const lowerName = String(fileName || '').toLowerCase()
  if (lowerName.includes('sdk_cn_official_userinfo') || lowerName.startsWith('yosdk_userinfo')) {
    return true
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false
  if ('UserInfo' in data || 'all_user_login_history' in data) return true
  if (('Token' in data || 'token' in data) && ('PassId' in data || 'DeviceID' in data || 'loginTime' in data)) {
    return true
  }
  return false
}

function isGachaGroup(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value) && ('Gid' in value || 'gid' in value) && Array.isArray(value.Ids || value.ids))
}

function isGachaGroupList(value) {
  return Array.isArray(value) && value.length > 0 && value.every(isGachaGroup)
}

function extractTrackerUid(raw) {
  let node = raw
  for (let i = 0; i < 6; i += 1) {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return ''
    for (const key of ['uid', 'UID', 'Uid', 'gameUid']) {
      const value = node[key]
      if (typeof value === 'string' || typeof value === 'number') {
        const text = String(value).trim()
        if (text) return text
      }
    }
    node = node.categories
  }
  return ''
}

function extractTrackerBuckets(raw) {
  if (isGachaGroupList(raw)) {
    return [{ categoryKey: null, groups: raw }]
  }
  let node = raw
  for (let i = 0; i < 6; i += 1) {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return null
    const intKeys = Object.keys(node).filter(key => /^\d+$/.test(key))
    if (intKeys.length) {
      const buckets = []
      intKeys.forEach(key => {
        const list = node[key]
        if (Array.isArray(list) && list.some(isGachaGroup)) {
          buckets.push({ categoryKey: Number(key), groups: list.filter(isGachaGroup) })
        }
      })
      if (buckets.length) return buckets
    }
    if (node.categories && typeof node.categories === 'object') {
      node = node.categories
      continue
    }
    if (isGachaGroupList(node.groups)) {
      return [{ categoryKey: null, groups: node.groups }]
    }
    return null
  }
  return null
}

function parseTrackerArchive(data, catalog) {
  const buckets = extractTrackerBuckets(data)
  if (!buckets) return null
  const uid = extractTrackerUid(data)
  const records = []
  const seenBatchCounts = new Map()

  buckets.forEach(({ categoryKey, groups }) => {
    // 归档可能按时间倒序或正序；保持原始索引以便同秒稳定排序
    const indexed = groups.map((group, idx) => ({
      gid: Number(group.Gid ?? group.gid ?? 0),
      time: Number(group.Time ?? group.time ?? 0),
      ids: (group.Ids || group.ids || []).map(Number).filter(id => id > 0 && !NON_GACHA_ITEM_IDS.has(id)),
      idx,
    }))
    // 如果首项时间晚于末项，说明是倒序，反转后再按时间升序稳定排序
    if (indexed.length > 1 && indexed[0].time > indexed[indexed.length - 1].time) {
      indexed.reverse()
    }
    indexed.sort((a, b) => a.time - b.time)

    indexed.forEach(entry => {
      if (!entry.ids.length) return
      const bannerMeta = catalog.banners[String(entry.gid)]
      const pool = mapPoolId({
        storageId: bannerMeta?.storageId,
        categoryKey,
        bannerId: entry.gid,
        ids: entry.ids,
      })
      const isLimited = pool.startsWith('limited-')
      const bannerName = bannerMeta?.name || (entry.gid ? `卡池 #${entry.gid}` : poolById(pool).short)
      const upSet = new Set(bannerMeta?.upIds || [])

      const pullsList = entry.ids.map(itemId => {
        const meta = catalog.items[String(itemId)]
        const isFiveStar = Boolean(meta)
        if (!isFiveStar) return { isFiveStar: false }
        let result = 'five'
        if (isLimited) {
          result = upSet.size ? (upSet.has(itemId) ? 'up' : 'off') : 'up'
        }
        return {
          isFiveStar: true,
          name: meta.name,
          result,
        }
      })

      const baseBatchKey = `${entry.gid}:${entry.time}:${entry.ids.join(',')}`
      const dupSeq = seenBatchCounts.get(baseBatchKey) || 0
      seenBatchCounts.set(baseBatchKey, dupSeq + 1)

      records.push(
        ...splitPullBatchToSegments({
          pullsList,
          pool,
          banner: bannerName,
          timestampSec: entry.time || Math.floor(Date.now() / 1000),
          uid,
          sourcePrefix: 'tracker',
          batchKey: `${uid || 'local'}:${baseBatchKey}:${dupSeq}`,
        }),
      )
    })
  })

  return {
    format: 'stella-sora-tracker',
    formatLabel: 'StellaSoraTracker / 归档 JSON',
    uid,
    records,
    warnings: [],
  }
}

function parseSsgachaJson(data, catalog) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const hasBanners = Array.isArray(data.banners) && data.banners.some(item => item && Array.isArray(item.history))
  const hasFlatHistory = Array.isArray(data.history) && data.history.some(item => item && (Array.isArray(item.ids) || Array.isArray(item.items)))
  if (!hasBanners && !hasFlatHistory) return null

  const uid = String(data.gameUid || data.uid || '').trim()
  const records = []
  const seenBatchCounts = new Map()

  const processEntry = ({ bannerId, storageId, storageKey, typeHint, bannerName, rateUpIds, entry }) => {
    const rawItems = Array.isArray(entry.items) && entry.items.length
      ? entry.items
      : (Array.isArray(entry.ids) ? entry.ids.map(id => ({ id })) : [])
    if (!rawItems.length) return

    const gid = Number(bannerId || entry.bannerId || 0)
    const bannerMeta = catalog.banners[String(gid)]
    const ids = rawItems.map(item => Number(item.id || 0)).filter(Boolean)
    const pool = mapPoolId({
      storageId: storageId || entry.storageId || bannerMeta?.storageId,
      poolType: storageKey || entry.storageKey,
      bannerId: gid,
      typeHint: typeHint || entry.type,
      ids,
    })
    const isLimited = pool.startsWith('limited-')
    const finalBannerName = bannerMeta?.name || String(bannerName || entry.bannerName || '').trim() || (gid ? `卡池 #${gid}` : poolById(pool).short)
    const upSet = new Set([
      ...(bannerMeta?.upIds || []),
      ...(rateUpIds || []),
    ])

    const pullsList = rawItems.map(item => {
      const itemId = Number(item.id || 0)
      const catalogItem = catalog.items[String(itemId)]
      const rarity = String(item.rarity || '').toUpperCase()
      const isFiveStar = rarity === 'SSR' || rarity === '5' || Boolean(catalogItem)
      if (!isFiveStar) return { isFiveStar: false }

      const name = translateName(item.name, itemId, catalog) || `五星 #${itemId || '?'}`
      let result = 'five'
      if (isLimited) {
        const isUp = Boolean(item.rateUp) || (itemId && upSet.has(itemId))
        result = isUp ? 'up' : (upSet.size || item.rateUp !== undefined ? 'off' : 'up')
      }
      return { isFiveStar: true, name, result }
    })

    const timeSec = Number(entry.time) || (entry.timeISO ? Math.floor(Date.parse(entry.timeISO) / 1000) : Math.floor(Date.now() / 1000))
    const fingerprint = ids.length ? ids.join(',') : rawItems.map(item => item.name || '?').join(',')
    const baseBatchKey = `${gid}:${timeSec}:${fingerprint}`
    const dupSeq = seenBatchCounts.get(baseBatchKey) || 0
    seenBatchCounts.set(baseBatchKey, dupSeq + 1)

    records.push(
      ...splitPullBatchToSegments({
        pullsList,
        pool,
        banner: finalBannerName,
        timestampSec: timeSec,
        uid,
        sourcePrefix: 'ssgacha',
        batchKey: `${uid || 'local'}:${baseBatchKey}:${dupSeq}`,
      }),
    )
  }

  if (hasBanners) {
    data.banners.forEach(banner => {
      const history = Array.isArray(banner.history) ? [...banner.history] : []
      if (history.length > 1 && Number(history[0].time || 0) > Number(history[history.length - 1].time || 0)) {
        history.reverse()
      }
      history.sort((a, b) => Number(a.time || 0) - Number(b.time || 0))
      const rateUpIds = Array.isArray(banner.rateUp5Star)
        ? banner.rateUp5Star.map(item => Number(item.id || 0)).filter(Boolean)
        : []
      history.forEach(entry => {
        processEntry({
          bannerId: banner.id,
          storageId: banner.storageId,
          storageKey: banner.storageKey,
          typeHint: banner.type,
          bannerName: banner.name,
          rateUpIds,
          entry,
        })
      })
    })
  } else {
    const history = [...data.history]
    if (history.length > 1 && Number(history[0].time || 0) > Number(history[history.length - 1].time || 0)) {
      history.reverse()
    }
    history.sort((a, b) => Number(a.time || 0) - Number(b.time || 0))
    history.forEach(entry => {
      processEntry({
        bannerId: entry.bannerId,
        storageId: entry.storageId,
        storageKey: entry.storageKey,
        typeHint: entry.type,
        bannerName: entry.bannerName,
        rateUpIds: [],
        entry,
      })
    })
  }

  return {
    format: 'ssgacha',
    formatLabel: 'ssgacha 官方导出 JSON',
    uid,
    records,
    warnings: [],
  }
}

function parseSsgfSinglePulls(rows, { uid = '', formatLabel = 'SSGF v1 开放格式', sourcePrefix = 'ssgf' }, catalog) {
  // 按卡池分组并按 pulled_at + seq_in_batch 升序排序
  const byPool = new Map()
  rows.forEach((row, index) => {
    const pool = mapPoolId({
      poolType: row.pool_type || row.poolType || row.pool,
      bannerId: row.banner_id || row.bannerId,
      typeHint: row.item_type || row.itemType,
    })
    const pulledAt = String(row.pulled_at || row.pulledAt || row.time || row.date || '').trim()
    const parsedMs = pulledAt ? Date.parse(pulledAt.replace(' ', 'T')) : NaN
    const tsMs = Number.isNaN(parsedMs) ? Date.now() + index : parsedMs
    const seq = Number(row.seq_in_batch ?? row.seqInBatch ?? index) || 0
    if (!byPool.has(pool)) byPool.set(pool, [])
    byPool.get(pool).push({ row, pool, pulledAt, tsMs, seq, index })
  })

  const records = []
  byPool.forEach((items, pool) => {
    items.sort((a, b) => a.tsMs - b.tsMs || a.seq - b.seq || a.index - b.index)
    const isLimited = pool.startsWith('limited-')
    let nonFiveCount = 0
    let segmentStart = null
    let segmentAnchor = ''

    const flushNonFive = () => {
      if (!nonFiveCount || !segmentStart) return
      const bannerMeta = catalog.banners[String(segmentStart.row.banner_id || segmentStart.row.bannerId || '')]
      const banner = String(segmentStart.row.pool_name || segmentStart.row.poolName || bannerMeta?.name || '').trim()
      records.push(
        normalizeRecord({
          date: segmentStart.pulledAt ? segmentStart.pulledAt.slice(0, 10) : dateValue(new Date(segmentStart.tsMs)),
          pool,
          banner,
          pulls: nonFiveCount,
          result: 'none',
          hitAt: 0,
          name: '',
          note: `导入自 ${formatLabel}`,
          createdAt: segmentStart.tsMs,
          sourceKey: `${sourcePrefix}:${uid || 'local'}:${pool}:pad:${segmentAnchor}:${nonFiveCount}`,
          uid,
        }),
      )
      nonFiveCount = 0
      segmentStart = null
      segmentAnchor = ''
    }

    items.forEach(item => {
      const { row } = item
      const rarityNum = Number(String(row.rarity || '').replace(/[^0-9]/g, ''))
      const isFive = rarityNum === 5 || String(row.rarity || '').toUpperCase() === 'SSR'
      const anchor = String(row.remote_id || row.remoteId || `${item.tsMs}:${item.seq}:${row.item_name || row.itemName || ''}`)

      if (!isFive) {
        if (!nonFiveCount) {
          segmentStart = item
          segmentAnchor = anchor
        }
        nonFiveCount += 1
        return
      }

      // 遇到五星：把前面累积的未出金抽数与本抽合并为一个精确命中段
      const pulls = nonFiveCount + 1
      const bannerMeta = catalog.banners[String(row.banner_id || row.bannerId || '')]
      const banner = String(row.pool_name || row.poolName || bannerMeta?.name || '').trim()
      const name = translateName(row.item_name || row.itemName || row.name, row.item_id, catalog)
      const rawUp = row.is_rate_up ?? row.isRateUp
      let result = 'five'
      if (isLimited) {
        if (rawUp === true || String(rawUp).toLowerCase() === 'true' || String(rawUp) === '1' || rawUp === '是') {
          result = 'up'
        } else if (rawUp === false || String(rawUp).toLowerCase() === 'false' || String(rawUp) === '0' || rawUp === '否') {
          result = 'off'
        } else {
          result = 'up'
        }
      }

      records.push(
        normalizeRecord({
          date: item.pulledAt ? item.pulledAt.slice(0, 10) : dateValue(new Date(item.tsMs)),
          pool,
          banner,
          pulls,
          result,
          hitAt: pulls,
          name,
          note: `导入自 ${formatLabel}`,
          createdAt: item.tsMs,
          sourceKey: `${sourcePrefix}:${uid || 'local'}:${pool}:hit:${anchor}`,
          uid,
        }),
      )
      nonFiveCount = 0
      segmentStart = null
      segmentAnchor = ''
    })

    flushNonFive()
  })

  return {
    format: sourcePrefix,
    formatLabel,
    uid,
    records,
    warnings: [],
  }
}

function parseSsgfJson(data, catalog) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const isSsgf = Boolean(data.info?.ssgf_version) || (
    Array.isArray(data.records)
    && data.records.length > 0
    && ('pulled_at' in data.records[0] || 'item_name' in data.records[0] || 'rarity' in data.records[0])
  )
  if (!isSsgf || !Array.isArray(data.records)) return null
  const uid = String(data.info?.uid || '').trim()
  return parseSsgfSinglePulls(data.records, {
    uid,
    formatLabel: 'SSGF v1 JSON',
    sourcePrefix: 'ssgf',
  }, catalog)
}

function splitCsvLine(line) {
  const result = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i += 1
      } else {
        inQuotes = !inQuotes
      }
    } else if ((ch === ',' || ch === '\t') && !inQuotes) {
      result.push(current.trim().replace(/^'(?=[=+@\-\t\r\n])/, ''))
      current = ''
    } else {
      current += ch
    }
  }
  result.push(current.trim().replace(/^'(?=[=+@\-\t\r\n])/, ''))
  return result
}

function parseCsvText(source, catalog) {
  const lines = source.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  if (!lines.length) return null
  const headers = splitCsvLine(lines[0]).map(cell => cell.toLowerCase())

  // SSGF / StellaSora-Gacha-Analyzer CSV
  if (headers.includes('pulled_at') && (headers.includes('item_name') || headers.includes('rarity'))) {
    const rows = lines.slice(1).map(line => {
      const cells = splitCsvLine(line)
      const obj = {}
      headers.forEach((key, idx) => {
        obj[key] = cells[idx] ?? ''
      })
      return obj
    })
    return parseSsgfSinglePulls(rows, {
      uid: '',
      formatLabel: '星塔旅人导出 CSV',
      sourcePrefix: 'ssgf-csv',
    }, catalog)
  }

  // 原站 CSV：日期,池子ID,抽数,结果,出金位置,名称,卡池名称,备注
  const records = lines
    .map((line, index) => {
      const values = splitCsvLine(line)
      if (index === 0 && /date|日期/i.test(values[0])) return null
      if (values.length < 3) return null
      const [date, pool, pulls, result, hitAt, name, banner, note] = values
      return normalizeRecord({
        date,
        pool: mapPoolId({ poolType: pool }),
        pulls,
        result,
        hitAt,
        name,
        banner,
        note,
        createdAt: Date.now() + index,
      })
    })
    .filter(Boolean)

  return {
    format: 'native-csv',
    formatLabel: '表格 CSV / 文本',
    uid: '',
    records,
    warnings: [],
  }
}

export function parseStarTowerImport(text, { fileName = '', catalog = createBaseCatalog() } = {}) {
  const source = String(text || '').replace(/^\uFEFF/, '').trim()
  if (!source) throw new Error('文件内容为空')

  if (source.startsWith('{') || source.startsWith('[')) {
    let data
    try {
      data = JSON.parse(source)
    } catch {
      throw new Error('JSON 格式不完整，请确认选择的是完整的抽卡记录文件')
    }

    if (isYostarCredentialObject(data, fileName)) {
      throw new Error(
        '检测到这是游戏客户端登录凭证文件（sdk_cn_official_userinfo / YoSDK_UserInfo），仅包含登录 Token，不包含抽卡历史本身。为保障账号安全，本页不会读取或保存你的 Token；请先在本机使用开源工具 ssgacha 或 StellaSoraTracker 导出 .json 抽卡记录后再拖入此处。',
      )
    }

    const ssgacha = parseSsgachaJson(data, catalog)
    if (ssgacha) return ssgacha

    const tracker = parseTrackerArchive(data, catalog)
    if (tracker) return tracker

    const ssgf = parseSsgfJson(data, catalog)
    if (ssgf) return ssgf

    if (Array.isArray(data)) {
      return {
        format: 'native-json',
        formatLabel: '本页备份 JSON',
        uid: '',
        records: data.map(normalizeRecord),
        warnings: [],
      }
    }

    if (Array.isArray(data.records)) {
      return {
        format: 'native-json',
        formatLabel: '本页备份 JSON',
        uid: String(data.uid || '').trim(),
        records: data.records.map(normalizeRecord),
        warnings: [],
      }
    }

    throw new Error('未识别该 JSON 结构。当前支持 ssgacha JSON、StellaSoraTracker 归档 JSON、SSGF v1 JSON 及本页备份 JSON。')
  }

  const csvResult = parseCsvText(source, catalog)
  if (csvResult && csvResult.records.length) return csvResult

  throw new Error('没有识别到有效的星塔旅人抽卡记录，请检查文件格式或展开下方「快速读取方案」。')
}
