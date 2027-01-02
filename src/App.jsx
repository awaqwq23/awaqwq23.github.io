import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from 'react'
import { Routes, Route, useLocation, Link } from 'react-router'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import BackToTop from './components/BackToTop'
import { useEconomyClock } from './games/aiEconomy'
import { useTheme } from './hooks/useTheme'

const Home = lazy(() => import('./pages/Home'))
const Blog = lazy(() => import('./pages/Blog'))
const Toys = lazy(() => import('./pages/Toys'))
const Games = lazy(() => import('./pages/Games'))
const About = lazy(() => import('./pages/About'))
const Docs = lazy(() => import('./pages/Docs'))
const TodayPicker = lazy(() => import('./pages/TodayPicker'))
const Lyrics = lazy(() => import('./pages/Lyrics'))
const StarTower = lazy(() => import('./pages/StarTower'))

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

function RouteProgress() {
  const bar = useRef(null)
  useEffect(() => {
    const update = () => {
      const height = document.documentElement.scrollHeight - window.innerHeight
      const fraction = height > 0 ? Math.max(0, Math.min(1, window.scrollY / height)) : 0
      bar.current.style.transform = `scaleX(${fraction})`
    }
    const observer = new ResizeObserver(update)
    observer.observe(document.body)
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])
  return <div className="route-progress-bar" ref={bar} aria-hidden="true" />
}

function NotFound() {
  return (
    <div className="page notfound">
      <div className="notfound-code">404</div>
      <h1>诶呀，页面走丢了喵</h1>
      <p>你要找的东西不在这里，也许它跑去别的星球了 🪐</p>
      <Link to="/" className="btn btn-primary"><i className="fas fa-home" /> 回到首页</Link>
    </div>
  )
}

export default function App() {
  useEconomyClock()
  const { pathname } = useLocation()
  const routeKey = pathname.split('/')[1].toLowerCase() || 'home'
  const [theme] = useTheme()
  useLayoutEffect(() => {
    document.documentElement.dataset.route = routeKey
    document.querySelector('meta[name="theme-color"]').content =
      getComputedStyle(document.documentElement).getPropertyValue('--bg-primary').trim()
  }, [routeKey, theme])

  return (
    <div className="app" data-route={routeKey}>
      <ScrollToTop />
      <RouteProgress />
      <Navbar />
      <main className="main-content">
        <Suspense fallback={<div className="route-loading"><i className="fas fa-spinner fa-spin" /><span>正在加载当前页面…</span></div>}><Routes>
          <Route path="/" element={<Home />} />
          <Route path="/blog" element={<Blog />} />
          <Route path="/toys" element={<Toys />} />
          <Route path="/games" element={<Games />} />
          <Route path="/about" element={<About />} />
          <Route path="/docs" element={<Docs />} />
          <Route path="/today" element={<TodayPicker />} />
          <Route path="/lyrics" element={<Lyrics />} />
          <Route path="/star-tower" element={<StarTower />} />
          <Route path="*" element={<NotFound />} />
        </Routes></Suspense>
      </main>
      <Footer />
      <BackToTop />
    </div>
  )
}
