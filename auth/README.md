# 独立 OAuth 2.0 / OpenID Connect 登录服务

入口为 `https://awaqwq233.com/auth/`。通过 GitHub 或邮箱验证码获取登录身份，再为已登记的应用签发本服务的授权码、ID Token 和 Access Token。协议与存储由 OpenIddict 7.7.2 处理；自定义代码负责登录身份、验证码、应用同意页面和受限的客户端登记配置。

本地模拟 GitHub、SMTP 测试已验证完整链路。真实 GitHub App 和 QQ SMTP 授权码尚未配置，生产尚未切换。

先看 [GitHub 注册与配置步骤](REGISTRATION.md)。

## 接口

| 路径 | 用途 |
| --- | --- |
| `/auth/.well-known/openid-configuration` | OIDC 发现文档，包含 JWKS 等实际地址 |
| `/auth/connect/authorize` | 授权码登录与用户同意 |
| `/auth/connect/token` | 授权码兑换与刷新 |
| `/auth/connect/userinfo` | 校验 Access Token 后返回获准的身份字段 |
| `/auth/connect/revoke` | 撤销令牌 |
| `/auth/connect/logout` | 经页面确认退出登录 |
| `/auth/signin-github` | 上游 GitHub OAuth App 回调 |
| `/auth/login` | GitHub 与邮箱注册/登录选择页面 |
| `/auth/login/email/send` | 带 CSRF 校验的验证码发送表单 |
| `/auth/login/email/verify` | 一次性验证码验证与邮箱账号注册 |
| `/auth/demo/` | 自带的公共客户端示例 |

只启用授权码和可选刷新，强制所有客户端使用 S256 PKCE。不启用 implicit/password/client_credentials 流程。精确回调地址、客户端权限、授权码单次使用、令牌有效期、刷新和撤销由 OpenIddict 校验。

默认 GitHub 用户均可对已登记的客户端进行登录授权。scope 控制输出：`openid` 提供主体 ID；`profile` 增加登录名；`email` 增加已验证的主邮箱。统一登录 Token 不包含 GitHub Token，也没有博客仓库写入能力。登录来源 ID 使用 `github:<数字ID>`，用户名不作为永久身份键。

## 邮箱注册与验证码

首次成功验证自动注册，无需密码；以后使用验证码登录。发件账号配置为 `820288706@qq.com`，收件人可使用其他邮箱。MailKit 4.18.1 通过 `smtp.qq.com:465` 的 TLS 连接发信，保留默认服务器证书验证。SMTP 授权码只保存在 `/etc/awa-site-auth.env`。

验证码为随机六位数字，10 分钟有效，一次使用，最多错误 5 次；数据库只存 ASP.NET PasswordHasher 的带盐 PBKDF2 校验值。验证码表单带 CSRF，验证票据经过加密签名，登录返回地址只接受本站授权页面。重复获取会使旧验证码失效。

每邮箱 60 秒间隔、每天最多 10 次；每 IP 每 10 分钟最多 5 次发送、30 次验证；全站每天最多 100 次邮件发送。邮箱与全站额度保存在 SQLite，重启不清零；IP 限制在当前实例内存中。个人 QQ 邮箱用于初期的小规模登录服务，扩大用户规模前应切换事务邮件服务、共享 IP 限流并增加人机验证，不直接提高个人邮箱额度。

邮箱身份使用随机、持久的 `email:<ID>`，不以可修改的邮箱地址作为 subject。邮箱与 GitHub 即使使用相同地址也不会自动合并账号；邮箱注册不会得到博客后台权限。`profile` 只输出“邮箱用户”显示名称，只有获准的 `email` scope 才输出邮箱地址。

新版本只为现有 SQLite 添加邮件账号、验证码和发送额度表，保留 OpenIddict 数据。旧版本回滚后这些附加表保留；不会删除账号、授权或令牌。

客户端必须使用成熟 OIDC SDK 校验签名、issuer、audience、过期时间、state 和 nonce。示例客户端通过已验证的 UserInfo 接口显示身份，不自行信任未验签的 ID Token。它把令牌仅保存在当前页面内存中，刷新页面须重新登录。

## 数据和密钥

- SQLite：`/var/lib/awa-site-auth/auth.db`，保存应用、授权和令牌状态。
- Cookie 保护密钥：同目录 `cookies/`。
- RSA 签名/加密证书：同目录 `signing.pfx`、`encryption.pfx`，首次启动创建，后续重启复用。
- 数据目录权限 700，私钥文件 600，systemd UMask 为 0077。配置中的 Client Secret 不写入公开仓库，OpenIddict 存储客户端 Secret 的校验值。
- Access/ID Token 有效期 10 分钟；Refresh Token 最多 8 小时。刷新旋转和服务重启后的刷新均已测试。

当前采用一组持久密钥，证书有效期两年。到期或计划轮换前，需要增加新旧密钥重叠注册再轮换；直接删除/替换当前证书会使现有令牌或刷新失败。多实例部署前还需要共享存储与密钥。SQLite 初始使用 EnsureCreated，升级有数据库结构变化的主版本前应引入迁移并备份。

退出浏览器登录不自动撤销其他应用已签发的令牌。应用可调用撤销接口，或者等待令牌过期。

## Heartbeat 兼容边界

保持当前 Heartbeat/Jishi 的生产认证和数据库，不在这次上线里更换采集器协议。Heartbeat 原版使用另一 AuthService 的固定 owner ID 和 ApiKey exchange；本服务签发 `github:<ID>`，也没有该 ApiKey exchange 接口。

后续如果要让 Heartbeat 接入这个统一登录，必须先备份并确定旧 owner 与新 subject 的映射，以及桌面采集器的认证方式。只替换 Authority 会导致旧数据无法找到，因此不能直接切换。

## 复现验证

```powershell
dotnet restore auth/IdentityServer.csproj
dotnet build auth/IdentityServer.csproj -c Release
node auth/tests/smoke.mjs
node auth/tests/email-smoke.mjs
dotnet publish auth/IdentityServer.csproj -c Release -p:UseAppHost=false -o auth/bin/site-release
```

测试使用假 GitHub 服务及本机 SQLite，覆盖发现/JWKS、上游 GitHub PKCE、同意/CSRF、精确回调、S256、ID Token RSA 验签、scope 隐私、授权码重放及错误 PKCE、刷新持久化与客户端绑定、令牌撤销和退出。

邮件测试要求 Node.js 22.13+（内置 `node:sqlite`）；模拟 SMTP 的认证和实际 MIME 邮件发送，验证注册、邮箱标准化、哈希存储、频率/每日额度、错误次数、有效期、重复/并发使用、服务重启、邮件发送失败、邮箱 OAuth 身份与隐私，以及旧数据库升级。不连接 QQ SMTP，也不向真实邮箱发信。

参考：[OpenIddict 服务配置](https://documentation.openiddict.com/guides/getting-started/creating-your-own-server-instance)、[声明输出与 scope](https://documentation.openiddict.com/configuration/claim-destinations.html)、[签名和加密凭据](https://documentation.openiddict.com/configuration/encryption-and-signing-credentials.html)。
