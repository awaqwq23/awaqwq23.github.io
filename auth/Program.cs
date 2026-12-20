using System.Net.Http.Headers;
using System.Security.Claims;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json;
using AwaIdentity;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using OpenIddict.Abstractions;
using OpenIddict.Server.AspNetCore;
using static OpenIddict.Abstractions.OpenIddictConstants;

var builder = WebApplication.CreateBuilder(args);
builder.Logging.AddFilter("OpenIddict", LogLevel.Warning);
builder.Logging.AddFilter("Microsoft.AspNetCore.Hosting.Diagnostics", LogLevel.Warning);
var config = builder.Configuration;
var development = builder.Environment.IsDevelopment();
var origin = config["Site:Origin"] ?? "https://awaqwq233.com";
if (!Uri.TryCreate(origin, UriKind.Absolute, out var siteUri) || siteUri.AbsolutePath != "/"
    || siteUri.UserInfo != "" || siteUri.Query != "" || siteUri.Fragment != ""
    || (siteUri.Scheme != "https" && !(development && siteUri.Scheme == "http" && siteUri.IsLoopback)))
    throw new InvalidOperationException("Site:Origin must be an HTTPS origin.");
var issuer = origin.TrimEnd('/') + "/auth/";
var dataDirectory = config["Auth:DataDirectory"] ?? (development
    ? Path.Combine(builder.Environment.ContentRootPath, ".test-run", "state") : "/var/lib/awa-site-auth");
Directory.CreateDirectory(dataDirectory);
if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(dataDirectory, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
var clients = RegisteredClient.Read(config["Auth:ClientsFile"] ?? Path.Combine(builder.Environment.ContentRootPath, "clients.example.json"), development);
var ready = !string.IsNullOrWhiteSpace(config["GitHub:ClientId"]) && !string.IsNullOrWhiteSpace(config["GitHub:ClientSecret"]);
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 64 * 1024);
builder.Services.AddControllers();
builder.Services.AddSingleton<VerificationMail>();
builder.Services.AddScoped<EmailCodes>();
builder.Services.Configure<ForwardedHeadersOptions>(options =>
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto);
builder.Services.AddDataProtection().SetApplicationName("awa-site-auth").PersistKeysToFileSystem(new DirectoryInfo(Path.Combine(dataDirectory, "cookies")));
builder.Services.AddAntiforgery(options =>
{
    options.Cookie.Name = "awa.auth.csrf";
    options.Cookie.Path = "/auth";
    options.Cookie.SecurePolicy = development ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
});
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(options =>
{
    options.Cookie.Name = "awa.auth.login";
    options.Cookie.Path = "/auth";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Lax;
    options.Cookie.SecurePolicy = development ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    options.ExpireTimeSpan = TimeSpan.FromHours(8);
    options.SlidingExpiration = false;
}).AddOAuth("GitHubIdentity", options =>
{
    options.ClientId = ready ? config["GitHub:ClientId"]! : "unconfigured";
    options.ClientSecret = ready ? config["GitHub:ClientSecret"]! : "unconfigured";
    options.CallbackPath = "/signin-github";
    options.AuthorizationEndpoint = "https://github.com/login/oauth/authorize";
    options.TokenEndpoint = "https://github.com/login/oauth/access_token";
    options.UserInformationEndpoint = "https://api.github.com/user";
    if (development && config["GitHub:TestProvider"] is { Length: > 0 } provider)
    {
        options.AuthorizationEndpoint = provider + "/authorize";
        options.TokenEndpoint = provider + "/token";
        options.UserInformationEndpoint = provider + "/user";
    }
    options.Scope.Add("read:user");
    options.Scope.Add("user:email");
    options.UsePkce = true;
    options.SaveTokens = false;
    options.CorrelationCookie.Path = "/auth";
    options.CorrelationCookie.SameSite = SameSiteMode.Lax;
    options.CorrelationCookie.SecurePolicy = development ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    options.Events.OnCreatingTicket = async context =>
    {
        async Task<JsonDocument> Get(string endpoint)
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, endpoint);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", context.AccessToken);
            request.Headers.UserAgent.ParseAdd("awa-site-auth/1.0");
            using var response = await context.Backchannel.SendAsync(request, context.HttpContext.RequestAborted);
            response.EnsureSuccessStatusCode();
            return JsonDocument.Parse(await response.Content.ReadAsStringAsync(context.HttpContext.RequestAborted));
        }
        using var user = await Get(context.Options.UserInformationEndpoint);
        var id = user.RootElement.GetProperty("id").GetInt64();
        if (id <= 0) throw new InvalidOperationException("Invalid GitHub identity.");
        context.Identity!.AddClaim(new Claim(Claims.Subject, "github:" + id));
        context.Identity.AddClaim(new Claim(ClaimTypes.Name, user.RootElement.GetProperty("login").GetString()!));
        using var emails = await Get(context.Options.UserInformationEndpoint + "/emails");
        var email = emails.RootElement.EnumerateArray().FirstOrDefault(item => item.GetProperty("primary").GetBoolean() && item.GetProperty("verified").GetBoolean());
        if (email.ValueKind == JsonValueKind.Object)
        {
            context.Identity.AddClaim(new Claim(Claims.Email, email.GetProperty("email").GetString()!));
            context.Identity.AddClaim(new Claim(Claims.EmailVerified, "true", ClaimValueTypes.Boolean));
        }
    };
    options.Events.OnRemoteFailure = context =>
    {
        context.HandleResponse();
        context.Response.Redirect("/auth/?error=login");
        return Task.CompletedTask;
    };
});
builder.Services.AddAuthorization();
builder.Services.AddDbContext<AuthDbContext>(options =>
{
    options.UseSqlite($"Data Source={Path.Combine(dataDirectory, "auth.db")}");
    options.UseOpenIddict();
});
var signing = AuthCertificates.LoadOrCreate(dataDirectory, "signing", X509KeyUsageFlags.DigitalSignature);
var encryption = AuthCertificates.LoadOrCreate(dataDirectory, "encryption", X509KeyUsageFlags.KeyEncipherment);
builder.Services.AddOpenIddict().AddCore(options => options.UseEntityFrameworkCore().UseDbContext<AuthDbContext>())
    .AddServer(options =>
    {
        options.SetIssuer(new Uri(issuer));
        options.SetAuthorizationEndpointUris("connect/authorize").SetTokenEndpointUris("connect/token")
            .SetUserInfoEndpointUris("connect/userinfo").SetRevocationEndpointUris("connect/revoke")
            .SetEndSessionEndpointUris("connect/logout");
        options.AllowAuthorizationCodeFlow().AllowRefreshTokenFlow().RequireProofKeyForCodeExchange();
        options.Configure(settings => settings.CodeChallengeMethods.Remove(CodeChallengeMethods.Plain));
        options.RegisterScopes(Scopes.OpenId, Scopes.Profile, Scopes.Email, Scopes.OfflineAccess);
        options.SetAccessTokenLifetime(TimeSpan.FromMinutes(10));
        options.SetIdentityTokenLifetime(TimeSpan.FromMinutes(10));
        options.SetRefreshTokenLifetime(TimeSpan.FromHours(8));
        options.AddSigningCertificate(signing).AddEncryptionCertificate(encryption).DisableAccessTokenEncryption();
        var host = options.UseAspNetCore().EnableAuthorizationEndpointPassthrough()
            .EnableTokenEndpointPassthrough().EnableUserInfoEndpointPassthrough().EnableEndSessionEndpointPassthrough();
        if (development) host.DisableTransportSecurityRequirement();
    });
var allowedOrigins = clients.SelectMany(client => client.RedirectUris).Select(url => new Uri(url).GetLeftPart(UriPartial.Authority)).Distinct().ToArray();
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy.WithOrigins(allowedOrigins)
    .WithHeaders("Authorization", "Content-Type").WithMethods("GET", "POST")));
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = 429;
    foreach (var (name, limit) in new[] { ("email-send", 5), ("email-verify", 30) })
        options.AddPolicy(name, context => System.Threading.RateLimiting.RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new System.Threading.RateLimiting.FixedWindowRateLimiterOptions
            { PermitLimit = limit, Window = TimeSpan.FromMinutes(10), QueueLimit = 0 }));
    options.GlobalLimiter = System.Threading.RateLimiting.PartitionedRateLimiter.Create<HttpContext, string>(context =>
        System.Threading.RateLimiting.RateLimitPartition.GetFixedWindowLimiter(context.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ =>
            new System.Threading.RateLimiting.FixedWindowRateLimiterOptions { PermitLimit = 120, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
});
var app = builder.Build();
app.UseForwardedHeaders();
app.UsePathBase("/auth");
app.UseRouting();
app.Use(async (context, next) =>
{
    if (context.Request.PathBase != "/auth" || (!development && context.Request.Host.Host != siteUri.Host))
    { context.Response.StatusCode = 404; return; }
    context.Response.Headers.CacheControl = "no-store";
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["Referrer-Policy"] = "no-referrer";
    context.Response.Headers["Content-Security-Policy"] = "default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
    try { await next(); }
    catch (AntiforgeryValidationException) { context.Response.StatusCode = 400; await context.Response.WriteAsync("页面验证已过期，请刷新授权页面。"); }
    catch (BadHttpRequestException) { context.Response.StatusCode = 400; }
});
app.UseCors();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapGet("/health", (VerificationMail mail) => Results.Ok(new { status = "ok", githubConfigured = ready, mailConfigured = mail.Configured, issuer }));
app.MapGet("/", (HttpContext context) => Results.Content("<!doctype html><html lang=zh-CN><meta charset=UTF-8><meta name=viewport content=\"width=device-width,initial-scale=1\"><title>统一登录 · awaqwq233</title><link rel=stylesheet href=/auth/assets/auth.css><main><h1>统一登录</h1><p>通过 GitHub 或邮箱验证码登录已登记的应用。</p><p>" + (context.User.Identity?.IsAuthenticated == true ? "已登录 · <a href=/auth/connect/logout>退出登录</a>" : "<a class=button href=/auth/login>邮箱注册 / 登录</a>") + "</p><p><a href=/auth/demo/>查看接入示例</a> · <a href=/admin/>博客后台</a> · <a href=/>个人主页</a></p></main></html>", "text/html"));
app.MapGet("/assets/{file}", (string file) => file switch
{
    "auth.css" => Results.File(Path.Combine(app.Environment.ContentRootPath, "wwwroot", file), "text/css"),
    "demo.js" => Results.File(Path.Combine(app.Environment.ContentRootPath, "wwwroot", file), "text/javascript"),
    _ => Results.NotFound()
});
foreach (var route in new[] { "/demo/", "/demo/callback" })
    app.MapGet(route, () => Results.File(Path.Combine(app.Environment.ContentRootPath, "wwwroot", "demo.html"), "text/html"));
await RegisteredClient.SeedAsync(app.Services, clients);
await EmailCodes.EnsureTablesAsync(app.Services);
await app.RunAsync();
