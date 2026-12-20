# GitHub 注册与服务器配置步骤

需要创建 **两个 GitHub OAuth App**。博客后台要写入公开仓库；统一登录服务只读取身份信息。分开注册能避免其他应用获得博客发布所用的 GitHub 权限。

## 1. 注册博客后台 App

1. 使用 `awaqwq23` 登录 GitHub。
2. 打开 Settings → Developer settings → OAuth Apps → New OAuth App，或直接打开 [注册页面](https://github.com/settings/applications/new)。
3. 按下面表格填写。
4. 点击 Register application。
5. 在应用详情页找到 Client ID，点击 Generate a new client secret 生成 Client Secret。需要重新验证 GitHub 登录时，由你自己完成。

| 字段 | 填写值 |
| --- | --- |
| Application name | `awaqwq233 Blog Admin` |
| Homepage URL | `https://awaqwq233.com/admin/` |
| Application description | `个人博客后台，通过 GitHub 登录并发布文章。` |
| Authorization callback URL | `https://awaqwq233.com/admin/signin-github` |
| Enable Device Flow | 不勾选 |

## 2. 注册统一登录 App

重复上述步骤，再创建第二个 App：

| 字段 | 填写值 |
| --- | --- |
| Application name | `awaqwq233 Unified Login` |
| Homepage URL | `https://awaqwq233.com/auth/` |
| Application description | `为已登记的应用提供统一 GitHub 登录。` |
| Authorization callback URL | `https://awaqwq233.com/auth/signin-github` |
| Enable Device Flow | 不勾选 |

两组 Client ID/Secret 不能填反。注册页面不需要手填 scope；程序发起登录时，博客后台申请 `public_repo`，统一登录申请 `read:user user:email`。用户会看到 GitHub 的授权页面。[GitHub 官方说明](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)。

注意：`public_repo` 是 GitHub 账号公开仓库层面的权限。本后台代码只写 `awaqwq23/awaqwq23.github.io`，但 OAuth App 的 Token 权限本身并不是单仓库限定。若要求 GitHub 平台层面仅允许这一仓库，应使用单仓库安装的 GitHub App。

## 3. 把密钥填入服务器

当前服务器是 `104.214.169.232`。先轮换此前出现在公开仓库里的服务器登录密码，并保留一个已登录的 SSH 会话验证新密码/密钥可用。GitHub Client Secret 不要发到聊天、放入前端代码或提交到仓库。

部署包已解压到暂存目录后，执行：

```bash
cd /tmp/awa-site-platform-20261014
sudo install -o root -g root -m 600 .env.example /etc/awa-site-admin.env
sudo install -o root -g root -m 600 auth-config/.env.example /etc/awa-site-auth.env
sudo install -o awaqwq233 -g awaqwq233 -m 600 auth-config/clients.example.json /etc/awa-site-auth-clients.json
sudoedit /etc/awa-site-admin.env
sudoedit /etc/awa-site-auth.env
```

**如果这些文件已经存在，不要用 install 覆盖它们**；只用 `sudoedit` 修改需要的字段。

在第一个文件里填写博客后台 App 的：

```text
GitHub__ClientId=第一个App的ClientID
GitHub__ClientSecret=第一个App的ClientSecret
```

在第二个文件里填写统一登录 App 的同名字段。保留示例中的其他配置。不要用 `cat` 输出密钥文件，也不要把填写后的文件带回提交包。

### QQ 邮箱验证码配置

1. 用 `820288706@qq.com` 登录 [QQ 邮箱](https://mail.qq.com/)，打开设置中的账户安全/第三方客户端服务，根据当前页面找到 POP3/IMAP/SMTP 服务。
2. 开启 SMTP，并按 QQ 邮箱提示完成身份验证，生成客户端授权码。使用授权码，不使用 QQ 登录密码。[腾讯 SMTP 参数说明](https://main.qcloudimg.com/raw/document/product/pdf/1270_46586_cn.pdf)。
3. 用 `sudoedit /etc/awa-site-auth.env` 填入下面两个字段；不要把授权码发到聊天或提交仓库。

```text
Mail__Username=820288706@qq.com
Mail__AuthorizationCode=你生成的QQ邮箱SMTP授权码
```

程序使用 `smtp.qq.com:465` 加密连接，验证证书，不提供跳过验证的选项。验证码发送给用户在注册页填写的邮箱，不固定发送到你的发件邮箱。无密码注册流程为：输入邮箱 → 获取验证码 → 验证成功自动注册；之后同样凭验证码登录。

上线预检会检查这两个字段存在。`mailConfigured: true` 只表示配置已填入，不等于 QQ 已接受发信；必须通过下方实际邮箱验证码流程确认投递成功。QQ 邮箱可能延迟投递或投递到垃圾箱，遇到退信先核对授权码与邮箱服务状态。

## 4. 预检、上线和验证

```bash
cd /tmp/awa-site-platform-20261014
sudo bash deploy/install.sh --preflight
```

预检通过后，上线命令是 `sudo bash deploy/install.sh --apply`。它会启动博客后台和统一登录服务，热重载 Nginx，并把根地址切换为个人主页。Heartbeat、Jishi 和它们的数据保持原部署，不重启。

切换时保存脚本打印的备份位置与回滚命令。没有配置真实 App、没有填写 SMTP 授权码、没有轮换暴露的服务器密码前，不应执行正式切换。

上线后：

1. 访问 `https://awaqwq233.com/`，确认是个人主页。
2. 检查 `/heartbeat/` 和 `/note/` 仍可使用。
3. 进入 `/admin/`，用 `awaqwq23` 授权登录，上传自己准备的 UTF-8 `.md` 博客并预览；发布后按提交记录核对 GitHub Pages 工作流，确认文章同时出现在域名主页和 `awaqwq23.github.io`。仓库原文、HTML 和列表在一次提交中更新，不需手动触发工作流。
4. 进入 `/auth/demo/`，通过统一登录并同意授权，确认显示自己的身份信息。
5. 检查 `/auth/.well-known/openid-configuration` 的 issuer 为 `https://awaqwq233.com/auth/`。
6. 进入 `/auth/login`，给自己可收信的邮箱发送验证码，完成注册；退出后再次验证码登录，确认能使用原账号。只有通过真实邮件投递才能确认 SMTP 配置可用。

## 5. 给另一个应用接入 OAuth/OIDC

在 `/etc/awa-site-auth-clients.json` 的数组里新增客户端。客户端 ID 唯一，回调 URL 必须精确匹配 HTTPS 地址，不能写通配符。

浏览器 SPA / 手机 / 桌面应用不能保管 Client Secret，使用公共客户端：

```json
{
  "clientId": "my-other-app",
  "displayName": "我的其他应用",
  "public": true,
  "redirectUris": ["https://另一个应用的域名/callback"],
  "postLogoutRedirectUris": ["https://另一个应用的域名/"],
  "scopes": ["openid", "profile"],
  "allowRefreshTokens": false
}
```

有独立后端的应用可使用 `public: false` 并填写至少 32 字符的随机 `clientSecret`。Secret 只放在该应用后端。所有客户端都必须使用授权码 + **S256 PKCE**；保密客户端还需提供 Client Secret。

如果应用需要最多 8 小时的离线刷新，设 `allowRefreshTokens: true`，并在 scopes 中加入 `offline_access`。如果需要主邮箱，还须登记并请求 `email`；用户会在同意页面看到这一权限。

客户端设置：

- Authority / Issuer：`https://awaqwq233.com/auth/`
- Discovery：`https://awaqwq233.com/auth/.well-known/openid-configuration`
- Response type：`code`
- PKCE method：`S256`
- Scope：至少 `openid`，按需 `profile` / `email` / `offline_access`

保存配置并校验 JSON 后，仅重启统一登录服务使登记生效：

```bash
sudo python3 -m json.tool /etc/awa-site-auth-clients.json > /dev/null
sudo systemctl restart awa-site-auth
```

不提供开放的动态客户端注册。默认允许 GitHub 用户登录已登记的客户端；这不授予博客后台权限，后台仍只接受 `awaqwq23` 的固定 GitHub 用户 ID。
