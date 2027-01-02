import { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router'

function useScrollReveal() {
  const ref = useRef(null)
  const [show, setShow] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const obs = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) { setShow(true); obs.unobserve(el) } },
      { threshold: 0.08 }
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  return [ref, show]
}

function AnimatedSection({ children, delay = 0, style }) {
  const [ref, show] = useScrollReveal()
  return (
    <div
      ref={ref}
      className={`reveal${show ? ' visible' : ''}`}
      style={{ transitionDelay: `${delay}s`, ...style }}
    >
      {children}
    </div>
  )
}

const features = [
  {
    to: '/blog',
    icon: 'fa-pen-fancy',
    accent: '#C85A3A',
    tint: 'rgba(200, 90, 58, 0.12)',
    bg: 'linear-gradient(135deg, #D96F4B, #A8442A)',
    tag: '手账 · 角色',
    title: '📝 博客与收藏',
    desc: '记录技术笔记、生活随想、喜好角色档案和表情包仓库。',
  },
  {
    to: '/games',
    icon: 'fa-dice',
    accent: '#E11D48',
    tint: 'rgba(225, 29, 72, 0.12)',
    bg: 'linear-gradient(135deg, #E11D48, #8B5CF6)',
    tag: '12 款街机',
    title: '🎮 游戏厅',
    desc: '合成大银鲸、算力奇点抽卡等 12 款小游戏，还有我的 Steam 游玩档案。',
  },
  {
    to: '/toys',
    icon: 'fa-cubes',
    accent: '#0F9D7A',
    tint: 'rgba(15, 157, 122, 0.12)',
    bg: 'linear-gradient(135deg, #10B981, #0D9488)',
    tag: '多站点联机',
    title: '🧸 小玩具工坊',
    desc: '散樱乱武牌谱、方块厨房、拾光记事、Heartbeat 与喵呜 API 都在这里。',
  },
  {
    to: '/today',
    icon: 'fa-wand-magic-sparkles',
    accent: '#EA580C',
    tint: 'rgba(234, 88, 12, 0.12)',
    bg: 'linear-gradient(135deg, #F97316, #EA580C)',
    tag: '概率救星',
    title: '🎲 今天选什么',
    desc: '从武大信息学部周边餐厅和我的 Steam 库里，一秒终结选择困难。',
  },
  {
    to: '/lyrics',
    icon: 'fa-microphone-lines',
    accent: '#D6336C',
    tint: 'rgba(214, 51, 108, 0.12)',
    bg: 'linear-gradient(135deg, #EC4899, #9333EA)',
    tag: 'KTV 大字本',
    title: '🎤 日语歌词本',
    desc: '带罗马音、中文对照与屏幕常亮模式的练歌小册子，随时开唱。',
  },
  {
    to: '/star-tower',
    icon: 'fa-wand-sparkles',
    accent: '#D97706',
    tint: 'rgba(217, 119, 6, 0.13)',
    bg: 'linear-gradient(135deg, #F59E0B, #7C3AED)',
    tag: '国服分析',
    title: '✨ 星塔抽卡',
    desc: '导入旅人与秘闻招募记录，查看垫抽、大保底和这一轮到底有多欧。',
  },
  {
    to: '/docs',
    icon: 'fa-book',
    accent: '#15803D',
    tint: 'rgba(21, 128, 61, 0.12)',
    bg: 'linear-gradient(135deg, #22C55E, #15803D)',
    tag: '260+ 书签',
    title: '🔖 资料收藏',
    desc: '每周自动同步 Edge 收藏夹与网易云歌单，顺便打包常用开发和 AI 工具。',
  },
  {
    to: '/about',
    icon: 'fa-user',
    accent: '#E05A47',
    tint: 'rgba(224, 90, 71, 0.12)',
    bg: 'linear-gradient(135deg, #FB7185, #E05A47)',
    tag: '关于 awa',
    title: '👤 关于我',
    desc: '武大软工、时尚小垃圾制造者、开源足迹与我的其他小站传送门。',
  },
]

const stickers = [
  { icon: '🎓', text: '武汉大学 · 软工' },
  { icon: '🎰', text: 'AI 老虎机开发' },
  { icon: '🧸', text: '时尚小垃圾收藏家' },
  { icon: '✨', text: '全世界幸福计划' },
]

const patQuips = [
  '喵呜～被拍了一下！',
  '好感度 +1 ✦',
  '今天也要开心哦！',
  '代码正在自动变好写（大概）',
  '再拍就要掉出时尚小垃圾啦～',
  '收到祝福：写 bug 退退退！',
]

const fortunes = [
  { rank: '大吉 ✦', title: '宜：搓一个小玩具', tip: '灵感会在摸鱼的第 7 分钟突然砸到头上，顺手记下来吧。', to: '/toys', cta: '去玩具工坊' },
  { rank: '上吉 🌸', title: '宜：来一局小游戏', tip: '今天手气很顺，去游戏厅破个本地最高分刚刚好。', to: '/games', cta: '去游戏厅' },
  { rank: '中吉 🍜', title: '宜：吃顿好的', tip: '别纠结晚饭吃啥了，交给「今天选什么」的命运之轮。', to: '/today', cta: '抽一顿饭' },
  { rank: '小吉 🎤', title: '宜：哼一首喜欢的歌', tip: '打开歌词本挑一首日文歌放松一下，效率反而更高。', to: '/lyrics', cta: '翻歌词本' },
  { rank: '欧气 ✨', title: '宜：查查保底进度', tip: '星光落袋，十连双金的气场正在靠近！', to: '/star-tower', cta: '看星塔抽卡' },
  { rank: '悠闲 📖', title: '宜：读一篇旧随笔', tip: '在温暖的纸页里慢慢翻翻博客和角色收藏，治愈值拉满。', to: '/blog', cta: '进博客角落' },
]

function CountUp({ end, suffix = '', duration = 900 }) {
  const [val, setVal] = useState(end)
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setVal(end)
      return undefined
    }
    let raf
    const t0 = performance.now()
    const tick = (now) => {
      const p = Math.min((now - t0) / duration, 1)
      const eased = 1 - Math.pow(1 - p, 3)
      setVal(Math.round(end * eased))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [end, duration])
  return <span>{val}{suffix}</span>
}

export default function Home() {
  const [posts, setPosts] = useState([])
  const [totalPosts, setTotalPosts] = useState(17)
  const [pats, setPats] = useState(0)
  const [patBounce, setPatBounce] = useState(false)
  const [fortune, setFortune] = useState(null)
  const [drawing, setDrawing] = useState(false)

  useEffect(() => {
    fetch('/blog/posts/index.json')
      .then(r => r.json())
      .then(d => {
        if (Array.isArray(d)) {
          setTotalPosts(d.length)
          setPosts(d.slice(0, 3))
        }
      })
      .catch(() => {})
  }, [])

  const stats = [
    { icon: 'fa-dice', value: 12, suffix: '', label: '款小游戏', accent: '#E11D48' },
    { icon: 'fa-bookmark', value: 260, suffix: '+', label: '条收藏', accent: '#15803D' },
    { icon: 'fa-pen-fancy', value: totalPosts, suffix: '', label: '篇文章', accent: '#C85A3A' },
    { icon: 'fa-mug-hot', value: 2027, suffix: '', label: '一直在折腾', accent: '#D97706' },
  ]

  function handlePat() {
    setPats(count => count + 1)
    setPatBounce(true)
    setTimeout(() => setPatBounce(false), 360)
  }

  function drawFortune() {
    if (drawing) return
    setDrawing(true)
    setTimeout(() => {
      const pool = fortune ? fortunes.filter(item => item.title !== fortune.title) : fortunes
      setFortune(pool[Math.floor(Math.random() * pool.length)])
      setDrawing(false)
    }, 260)
  }

  const activeQuip = pats > 0 ? patQuips[(pats - 1) % patQuips.length] : '点我拍拍 awa，领取今日好运 ✦'

  return (
    <div className="page home-page">
      {/* ====== Editorial Studio Hero ====== */}
      <section className="hero">
        <div className="hero-bg" aria-hidden="true">
          <div className="hero-gradient" />
          <div className="shape s1" />
          <div className="shape s2" />
          <div className="shape s3" />
          <div className="shape s4" />
        </div>

        <div className="hero-grid">
          <div className="hero-content">
            <span className="hero-greeting">
              <span className="wave">👋</span> 你好哇，欢迎来到 awa 的手账宇宙
            </span>
            <h1 className="hero-title">
              <span className="gradient-text">awaqwq233</span> 的小站
            </h1>
            <p className="hero-subtitle">
              这里是 <strong>awaqwq233</strong> 的个人空间。
              目前是武汉大学的学生，喜欢写代码、做时尚小垃圾喵，目标是全世界幸福！
            </p>

            <div className="sticker-row" aria-label="个人标签">
              {stickers.map(s => (
                <span key={s.text} className="sticker-chip">
                  <span>{s.icon}</span> {s.text}
                </span>
              ))}
            </div>

            <div className="hero-actions">
              <Link to="/blog" className="btn btn-primary">
                <i className="fas fa-book-open" /> 浏览博客
              </Link>
              <Link to="/toys" className="btn btn-glass">
                <i className="fas fa-cubes" /> 逛逛玩具
              </Link>
              <button type="button" className={`btn btn-fortune${drawing ? ' is-drawing' : ''}`} onClick={drawFortune}>
                <i className={`fas ${drawing ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`} />
                {fortune ? '再抽一支小签' : '抽一支今日小签'}
              </button>
            </div>
          </div>

          <aside className="hero-side" aria-label="awa 互动名片">
            <div className="pocket-card">
              <div className="pocket-card-top">
                <span className="pocket-dot" />
                <span>AWA · STUDIO CARD</span>
                <span className="pocket-pats">拍拍 × {pats}</span>
              </div>

              <button
                type="button"
                className={`pocket-avatar-btn${patBounce ? ' is-bouncing' : ''}`}
                onClick={handlePat}
                aria-label="拍拍 awa 头像"
              >
                <img
                  src="https://avatars.githubusercontent.com/u/26668842?v=4"
                  alt="awaqwq233"
                />
                <span className="pocket-spark" aria-hidden="true">✦</span>
              </button>

              <p className="pocket-quip" role="status">{activeQuip}</p>

              {fortune ? (
                <div className="fortune-slip" key={fortune.title}>
                  <div className="fortune-slip-head">
                    <span className="fortune-rank">{fortune.rank}</span>
                    <strong>{fortune.title}</strong>
                  </div>
                  <p>{fortune.tip}</p>
                  <Link to={fortune.to} className="fortune-link">
                    {fortune.cta} <i className="fas fa-arrow-right" />
                  </Link>
                </div>
              ) : (
                <div className="pocket-mini-links">
                  <Link to="/games"><span>🎮</span> 12 款小游戏</Link>
                  <Link to="/today"><span>🍜</span> 今天吃什么</Link>
                  <a href="https://awaqwq233.com/kitchen/" target="_blank" rel="noopener noreferrer"><span>🥕</span> 方块厨房</a>
                  <a href="https://awaqwq233.com/note/" target="_blank" rel="noopener noreferrer"><span>📒</span> 拾光记事</a>
                </div>
              )}
            </div>
          </aside>
        </div>
      </section>

      {/* ====== Stats ====== */}
      <section className="stats-section">
        <div className="stats-band">
          {stats.map((s, i) => (
            <AnimatedSection key={s.label} delay={i * 0.06}>
              <div className="stat-item" style={{ '--stat-accent': s.accent }}>
                <i className={`fas ${s.icon}`} />
                <div className="stat-num"><CountUp end={s.value} suffix={s.suffix} /></div>
                <div className="stat-label">{s.label}</div>
              </div>
            </AnimatedSection>
          ))}
        </div>
      </section>

      {/* ====== Multi-World Features ====== */}
      <section className="features-section">
        <AnimatedSection>
          <div className="section-header world-header">
            <span className="world-kicker">EXPLORE THE ROOMS</span>
            <h2>探索本站的八个角落</h2>
            <p>每个房间都有自己的颜色与脾气，随便推门逛逛吧 ✦</p>
            <div className="section-line" />
          </div>
        </AnimatedSection>

        <div className="features-grid">
          {features.map((f, i) => (
            <AnimatedSection key={f.to} delay={i * 0.06}>
              <Link
                to={f.to}
                className="feature-card"
                style={{ '--card-accent': f.accent, '--card-tint': f.tint }}
              >
                <div className="feature-card-top">
                  <div className="feature-icon" style={{ background: f.bg }}>
                    <i className={`fas ${f.icon}`} />
                  </div>
                  <span className="feature-pill">{f.tag}</span>
                </div>
                <h3>{f.title}</h3>
                <p>{f.desc}</p>
                <span className="card-link">
                  前往探索 <i className="fas fa-arrow-right" />
                </span>
              </Link>
            </AnimatedSection>
          ))}
        </div>
      </section>

      {/* ====== Latest Posts ====== */}
      <section className="latest-section">
        <AnimatedSection>
          <div className="section-header world-header">
            <span className="world-kicker">FRESH FROM THE DESK</span>
            <h2>📌 最新文章</h2>
            <div className="section-line" />
          </div>
        </AnimatedSection>

        <div className="blog-list">
          {posts.length > 0 ? (
            posts.map((post, i) => (
              <AnimatedSection key={post.url} delay={i * 0.08}>
                <a href={post.url} className="blog-post-card blog-post-link">
                  <div className="post-meta">
                    <span className="post-date">
                      <i className="far fa-calendar-alt" /> {post.date}
                    </span>
                    <span className={`post-category ${post.category}`}>
                      {post.categoryLabel || post.category}
                    </span>
                  </div>
                  <h3>{post.title}</h3>
                  <p>{post.excerpt}</p>
                  {post.tags && (
                    <div className="post-tags">
                      {post.tags.map(t => <span key={t} className="post-tag">#{t}</span>)}
                    </div>
                  )}
                </a>
              </AnimatedSection>
            ))
          ) : (
            <p className="text-muted" style={{ textAlign: 'center', padding: '2rem' }}>
              <i className="fas fa-spinner fa-spin" /> 加载中...
            </p>
          )}
        </div>

        <AnimatedSection delay={0.16}>
          <div style={{ textAlign: 'center', marginTop: '2rem' }}>
            <Link to="/blog" className="btn btn-outline">
              查看全部文章 <i className="fas fa-arrow-right" />
            </Link>
          </div>
        </AnimatedSection>
      </section>
    </div>
  )
}
