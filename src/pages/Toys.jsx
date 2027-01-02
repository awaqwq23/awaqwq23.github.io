import { useState } from 'react'
import { Link } from 'react-router'
import { useScrollReveal } from '../hooks/useScrollReveal'

function AS({ children, d = 0 }) {
  const [ref, show] = useScrollReveal()
  return <div ref={ref} className={`reveal${show ? ' visible' : ''}`} style={{ transitionDelay: `${d}s` }}>{children}</div>
}

const toys = [
  { name: '散樱乱武 · 女神牌谱', desc: '查阅各赛季卡牌、组建和导出卡组，以及自制卡牌。', url: '/furuyoni/', bg: 'linear-gradient(135deg, #392b48, #995675)', icon: 'fa-fan', badge: 'LIVE' },
  { name: '🎮 小游戏厅', desc: '合成大银鲸、ChatGPT 上下文、Claude 风控排查、SEPA 手速测试… 12 款纯浏览器小游戏！', to: '/games', bg: 'linear-gradient(135deg, #F59E0B, #EF4444)', icon: 'fa-dice', badge: '站内' },
  { name: '💓 Heartbeat', desc: '一个用来视奸我电脑在干什么的小玩具，copy from quq，her github：https://github.com/shenxianovo/Heartbeat', url: 'https://awaqwq233.com/heartbeat/', bg: 'linear-gradient(135deg, #E13D89, #7C3AED)', icon: 'fa-heart', badge: '联机' },
  { name: '🔖 资料收藏', desc: '我的收藏夹、开发软件、AI 工具与娱乐导航合集，好东西都堆在这儿。', to: '/docs', bg: 'linear-gradient(135deg, #10B981, #059669)', icon: 'fa-bookmark', badge: '站内' },
  { name: '✨ 星塔抽卡分析器', desc: '记录星塔旅人国服角色与秘闻池，查看保底进度和欧非程度。', to: '/star-tower', bg: 'linear-gradient(135deg, #C49A45, #8066A6)', icon: 'fa-wand-sparkles', badge: '站内' },
  { name: '🥕 方块厨房', desc: '把 MC 原版和农夫乐事食材放上橡木灶台，盲盒下锅看看今晚吃什么。', url: 'https://awaqwq233.com/kitchen/', bg: 'linear-gradient(135deg, #8F5728, #396D42)', icon: 'fa-carrot', badge: 'LIVE' },
  { name: '📒 拾光记事', desc: '温暖米白信纸风格的待办、打卡与积分手账本，记录每个发光瞬间。', url: 'https://awaqwq233.com/note/', bg: 'linear-gradient(135deg, #D96F4B, #9A4A35)', icon: 'fa-book-open', badge: 'LIVE' },
  { name: '🐱 喵呜 API', desc: '奶油橘猫咖啡馆风格的趣味 API 小站，带逗猫激光棒与猫语切换。', url: 'https://api.awaqwq233.com/', bg: 'linear-gradient(135deg, #F06A2B, #FF7FA0)', icon: 'fa-cat', badge: '联机' },
]
const filters = ['全部', '独立站点', '站内工具']

export default function Toys() {
  const [filter, setFilter] = useState('全部')
  const visibleToys = toys.filter(toy => filter === '全部' || (filter === '站内工具' ? toy.to : !toy.to))
  return (
    <div className="page">
      <AS>
        <div className="section-header world-header">
          <span className="world-kicker">TOY WORKSHOP</span>
          <h1><i className="fas fa-gamepad" /> 小玩具</h1>
          <p>一些有趣的小项目，部署在不同的服务器上 🚀</p>
          <div className="section-line" />
        </div>
      </AS>
      <div className="world-toolbar">
        <div className="filter-pills" role="group" aria-label="筛选玩具">
          {filters.map(item => <button type="button" key={item} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>)}
        </div>
      </div>
      <div className="toys-grid">
        {visibleToys.map((toy, i) => (
          <AS key={toy.name} d={i * 0.1}>
            <div className="toy-card">
              <div className="toy-card-img" style={{ background: toy.bg }}>
                <i className={`fas ${toy.icon}`} />
                <span className="toy-badge">{toy.badge}</span>
              </div>
              <div className="toy-card-body">
                <h3>{toy.name}</h3>
                <p>{toy.desc}</p>
                {toy.to ? <Link to={toy.to} className="btn btn-sm btn-primary"><i className="fas fa-arrow-right" /> 进入</Link> : <a href={toy.url} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-primary"><i className="fas fa-external-link-alt" /> 打开玩具</a>}
              </div>
            </div>
          </AS>
        ))}
      </div>
    </div>
  )
}
