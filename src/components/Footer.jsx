const sisterSites = [
  { name: '站点小屋', url: 'https://awaqwq233.com/' },
  { name: '方块厨房', url: 'https://awaqwq233.com/kitchen/' },
  { name: '拾光记事', url: 'https://awaqwq233.com/note/' },
  { name: 'Heartbeat', url: 'https://awaqwq233.com/heartbeat/' },
  { name: '喵呜 API', url: 'https://api.awaqwq233.com/' },
]

export function SisterSites() {
  return (
    <nav className="sister-sites" aria-label="我的其他小站">
      {sisterSites.map(site => <a key={site.url} href={site.url} target="_blank" rel="noopener noreferrer">{site.name}<span aria-hidden="true"> ↗</span></a>)}
    </nav>
  )
}

export default function Footer() {
  return (
    <footer className="site-footer">
      <SisterSites />
      <div className="footer-inner">
        <span>© 2025-2027 <a href="https://github.com/awaqwq23" target="_blank" rel="noopener noreferrer">awaqwq233</a> · Made with ✦</span>
        <span>Hosted on <a href="https://pages.github.com/" target="_blank" rel="noopener noreferrer">GitHub Pages</a></span>
      </div>
    </footer>
  )
}
