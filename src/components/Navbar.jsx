import { useState, useEffect, useRef } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router'
import ThemeToggle from './ThemeToggle'

const links = [
  { to: '/', icon: 'fa-home', label: '首页' },
  { to: '/blog', icon: 'fa-pen-fancy', label: '博客' },
  { to: '/toys', icon: 'fa-cubes', label: '小玩具' },
  { to: '/games', icon: 'fa-gamepad', label: '游戏' },
  { to: '/today', icon: 'fa-wand-magic-sparkles', label: '今天选啥' },
  { to: '/lyrics', icon: 'fa-microphone-lines', label: '歌词本' },
  { to: '/star-tower', icon: 'fa-wand-sparkles', label: '星塔抽卡' },
  { to: '/docs', icon: 'fa-book', label: '文档' },
  { to: '/about', icon: 'fa-info-circle', label: '关于' },
]

const greetings = ['欢迎来到 awa 的小站喵～', '今天也要开心哦 ✦', '又在摸鱼逛小站嘛～', '送你一颗小星星！']

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const nextGreeting = useRef(0)
  const [toast, setToast] = useState('')

  function teleport() {
    const current = location.pathname.toLowerCase().replace(/\/+$/, '') || '/'
    const choices = links.filter(link => link.to !== current)
    navigate(choices[Math.floor(Math.random() * choices.length)].to)
  }

  useEffect(() => {
    if (!toast) return
    const timeout = setTimeout(() => setToast(''), 2300)
    return () => clearTimeout(timeout)
  }, [toast])

  useEffect(() => {
    setMobileOpen(false)
  }, [location])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <>
      <nav className={`navbar${scrolled ? ' scrolled' : ''}`}>
        <div className="nav-inner">
          <NavLink to="/" className="nav-logo" onClick={() => setToast(greetings[nextGreeting.current++ % greetings.length])}>
            <span className="nav-logo-icon" aria-hidden="true">✦</span>
            <span className="nav-logo-text">awaqwq233</span>
          </NavLink>

          <div id="site-links" className={`nav-links${mobileOpen ? ' open' : ''}`}>
            {links.map(link => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === '/'}
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                <i className={`fas ${link.icon}`} />
                {link.label}
              </NavLink>
            ))}
          </div>

          <div className="nav-actions">
            <button className="teleport" onClick={teleport} title="随缘传送" aria-label="随缘传送">
              <i className="fas fa-shuffle" aria-hidden="true" />
            </button>
            <ThemeToggle />
            <button
              className="mobile-menu-btn"
              onClick={() => setMobileOpen(p => !p)}
              aria-label="菜单"
              aria-expanded={mobileOpen}
              aria-controls="site-links"
            >
              <i className={`fas ${mobileOpen ? 'fa-times' : 'fa-bars'}`} />
            </button>
          </div>
        </div>
        <div role="status" className="logo-toast">{toast && <span key={toast}>{toast}</span>}</div>
      </nav>
      {mobileOpen && <div className="nav-overlay" onClick={() => setMobileOpen(false)} />}
    </>
  )
}
