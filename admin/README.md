# 个人主页、Heartbeat 子站和博客后台

这次变更已经在本地完成编译、主站构建和模拟 GitHub OAuth/发布测试。生产服务器尚未切换；需要先创建 GitHub OAuth App、填写服务器环境变量，再执行下面的预检和部署。

## 地址与现有服务

| 地址 | 用途 |
| --- | --- |
| `https://awaqwq233.com/` | 现有个人主页，Nginx 代理 GitHub Pages 的页面与资源 |
| `https://awaqwq233.com/heartbeat/` | 原有 Heartbeat 前端，保持现有后端和采集数据 |
| `https://awaqwq233.com/admin/` | GitHub 登录、文章上传/预览/发布、部署状态 |
| `https://awaqwq233.com/auth/` | 为已登记的应用提供独立 OAuth/OIDC 登录 |
| `https://awaqwq233.com/note/` | 原有 Jishi，保持原路由 |
| `https://awaqwq23.github.io/` | 原有 GitHub Pages 地址，继续更新 |

2026-10-14 已通过 DNS 和只读 SSH 核实：现役服务器是 `104.214.169.232`，Nginx 站点文件是 `/etc/nginx/sites-available/awaqwq233-heartbeat`，Heartbeat 来自 `/srv/heartbeat/current`。旧地址 `57.158.99.134` 不是当前域名的生产目标。部署时再次预检，不能只依赖这份快照。

主页直接代理现有 GitHub Pages，因此后台发布后两个主页地址自动更新。这个选择依赖服务器能访问 GitHub Pages；如果以后需要主站脱离 GitHub 可用性，应改为同步构建产物到服务器本地静态目录。

## GitHub OAuth App

完整步骤见 [两个 GitHub App 的注册和服务器配置](../auth/REGISTRATION.md)。博客后台 App 在 [GitHub OAuth App 注册页](https://github.com/settings/applications/new) 创建：

- Application name：`awaqwq233 Personal Site`
- Homepage URL：`https://awaqwq233.com`
- Application description：`个人博客后台，通过 GitHub 登录并发布文章到 awaqwq23.github.io。`
- Authorization callback URL：`https://awaqwq233.com/admin/signin-github`
- 不需要启用 Device Flow。

创建后生成 Client Secret。把 Client ID 和 Client Secret 填入服务器 `/etc/awa-site-admin.env`，参考 [.env.example](.env.example)。不要把 Client Secret 发到聊天、写入公共仓库或塞进前端代码。

```bash
sudo install -m 600 .env.example /etc/awa-site-admin.env
sudoedit /etc/awa-site-admin.env
```

后台只允许 GitHub 固定用户 ID `26668842`（当前登录名 `awaqwq23`），不能靠提交一个用户名进入后台。另有独立的 [OAuth/OIDC 授权服务器](../auth/README.md)，负责给其他应用提供登录，使用第二个只读身份的 GitHub App。当前代码没有替换 Heartbeat 的认证协议。

申请的 GitHub scope 是 `public_repo`。GitHub OAuth App 的该 scope 可以访问账号拥有权限的公开仓库，不是单仓库限定；本服务把写入目标固定为 `awaqwq23/awaqwq23.github.io` 的 `main` 分支。如以后需要 GitHub 平台层面的单仓库权限，应迁移为仅安装到该仓库的 GitHub App。

协议依据：[GitHub OAuth 授权码与 PKCE 文档](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)。

## 上传与更新文章

1. 用 GitHub 登录后台。
2. 填写标题、英文文章地址、日期、分类和可选摘要/标签。
3. 上传 UTF-8 `.md` / `.markdown`、`.txt` 或 `.docx`（最多 2MB），也可以直接输入 Markdown 或纯文本正文。
4. 点击预览，检查正文后发布。
5. 后台一次提交原文、静态 HTML 和 `public/blog/posts/index.json`。
6. 原有 GitHub Pages `deploy.yml` 因该用户 Token 产生的提交启动；后台显示对应提交的部署状态。

更新文章时，从已有文章列表选择，并上传完整正文。重复地址、未列入索引的已占用文件、列表被别人更新、分支并发更新都会拒绝覆盖；不使用强推。GitHub 断网且最终提交状态不明时，先检查提交记录，再重试。

Markdown 使用 Markdig 1.4.0，支持标题、引用、列表、代码块、表格和图片链接；文件原文保存在 `docs/blog/<地址>.md`，网页与文章列表由服务器生成。标题、日期、分类和摘要来自后台表单，不读取 YAML frontmatter 元数据。Markdown 内嵌 HTML 被转义，普通/自动链接只允许 HTTP、HTTPS、mailto 或安全相对地址；图片只允许 HTTPS 或安全相对地址，不执行脚本或 data/javascript 链接。图片文件须先放到可访问的地址，本次不提供图片文件上传。

Word 转换保留文本、段落、换行和制表符；不会上传内嵌图片或重建 Word 原排版。纯文本会进行 HTML 转义。

可先访问 `/auth/login` 使用 GitHub 或邮箱登录统一身份服务，再从页面进入 `/admin/`。后台会另行申请 GitHub 的仓库写入授权，只接受你的固定 GitHub ID。邮箱注册或其他应用的 OAuth Token 都不会获得后台发布权限。不能把统一登录的只读 Token 当作 GitHub 仓库写入 Token。

GitHub Token 保存在服务器内存会话中；浏览器只持有 HttpOnly Cookie。重启服务后须重新登录。会话与登录票据最长 8 小时，并带 CSRF 校验、OAuth state、PKCE、请求体限制和请求速率限制。

## 验证

```powershell
dotnet build admin/SiteAdmin.csproj -c Release
node admin/tests/smoke.mjs
npm run build
dotnet publish admin/SiteAdmin.csproj -c Release -o admin/bin/site-release
./admin/deploy/package.ps1
```

`smoke.mjs` 使用本机假 GitHub 服务验证真实 ASP.NET 中间件，不接触生产 Token、仓库或服务器。覆盖匿名拒绝、state/PKCE、固定账号限制、CSRF、Word/UTF-8/Markdown 文件校验、链接与脚本防护、Markdown 原文保留、三个文件的原子提交、旧列表/重复地址/未索引文件/并发冲突保护，以及退出登录。

## 生产部署与回滚

部署包布局：`publish/` 是博客后台产物，`auth-publish/` 是统一登录产物，`auth-config/` 是无凭据的配置示例，`deploy/` 是脚本和配置。把包上传到 `/tmp/awa-site-platform-<版本>/`，按注册步骤填写两个服务的环境文件和 OAuth 客户端配置后：

```bash
cd /tmp/awa-site-platform-<版本>
sudo bash deploy/install.sh --preflight
sudo bash deploy/install.sh --apply
```

预检核实 .NET 10、Heartbeat/Jishi/Nginx 活跃状态、现有路由、两组 OAuth 配置权限、客户端配置和 5090/5092 端口。应用时先备份原站点配置/服务定义和上一版本指向，再以原子替换切换两个服务版本及 Nginx 配置。新后台和统一登录仅监听 `127.0.0.1:5090`、`127.0.0.1:5092`，不开放数据库或额外公网端口。

涉及的服务操作：启动/重启 `awa-site-admin` 和 `awa-site-auth`，热重载 Nginx。没有设计 Heartbeat/Jishi 停机操作；热重载预计不会中断已有连接，但上线前仍须验证完整配置。

备份目录：`/var/backups/awa-site-platform/YYYYMMDD-HHMMSS`。部署过程出错自动恢复站点配置，保留备份和发布目录。手动回滚：

```bash
sudo bash deploy/rollback.sh YYYYMMDD-HHMMSS
```

回滚服务代码与路由，不覆盖数据库、密钥或你手动修改的环境/客户端配置。改动真实配置前，应通过服务器受限目录下的备份保留旧值，不能提交或复制到公开部署包。

上线后须检查根主页、`/heartbeat/`、`/note/`、`/admin/health`，使用真实 GitHub 账号登录一次，再经后台发布一篇自己批准的文章确认 GitHub Pages 更新。当前本地测试通过不代表这些生产步骤已经完成。
