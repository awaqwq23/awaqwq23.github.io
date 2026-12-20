using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using SiteAdmin;
using System.Threading.RateLimiting;

var builder = WebApplication.CreateBuilder(args);
var configuration = builder.Configuration;
var development = builder.Environment.IsDevelopment();
var ownerId = configuration["GitHub:OwnerId"] ?? "26668842";
var origin = configuration["Site:Origin"] ?? "https://awaqwq233.com";
if (!Uri.TryCreate(origin, UriKind.Absolute, out var siteUri)
    || (!development && siteUri.Scheme != "https") || siteUri.AbsolutePath != "/")
    throw new InvalidOperationException("Site:Origin must be an HTTPS origin.");

var ready = !string.IsNullOrWhiteSpace(configuration["GitHub:ClientId"])
    && !string.IsNullOrWhiteSpace(configuration["GitHub:ClientSecret"]);
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 3 * 1024 * 1024);
builder.Services.Configure<FormOptions>(options => options.MultipartBodyLengthLimit = 2 * 1024 * 1024);
builder.Services.Configure<ForwardedHeadersOptions>(options =>
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto);
var protection = builder.Services.AddDataProtection().SetApplicationName("awa-site-admin");
if (configuration["Site:KeyDirectory"] is { Length: > 0 } keys)
    protection.PersistKeysToFileSystem(new DirectoryInfo(keys));
builder.Services.AddDistributedMemoryCache();
builder.Services.AddSession(options =>
{
    options.Cookie.Name = "awa.admin.session";
    options.Cookie.Path = "/admin";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Lax;
    options.Cookie.SecurePolicy = development ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    options.IdleTimeout = TimeSpan.FromHours(8);
});
builder.Services.AddAntiforgery(options =>
{
    options.HeaderName = "X-CSRF-Token";
    options.Cookie.Name = "awa.admin.csrf";
    options.Cookie.Path = "/admin";
    options.Cookie.SecurePolicy = development ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
});
builder.Services.AddAuthentication(options =>
{
    options.DefaultScheme = CookieAuthenticationDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = "GitHub";
}).AddCookie(options =>
{
    options.Cookie.Name = "awa.admin.auth";
    options.Cookie.Path = "/admin";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Lax;
    options.Cookie.SecurePolicy = development ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    options.ExpireTimeSpan = TimeSpan.FromHours(8);
    options.SlidingExpiration = false;
    options.Events.OnRedirectToLogin = context => { context.Response.StatusCode = 401; return Task.CompletedTask; };
    options.Events.OnRedirectToAccessDenied = context => { context.Response.StatusCode = 403; return Task.CompletedTask; };
}).AddOAuth("GitHub", options =>
{
    options.ClientId = ready ? configuration["GitHub:ClientId"]! : "unconfigured";
    options.ClientSecret = ready ? configuration["GitHub:ClientSecret"]! : "unconfigured";
    options.CallbackPath = "/admin/signin-github";
    options.AuthorizationEndpoint = "https://github.com/login/oauth/authorize";
    options.TokenEndpoint = "https://github.com/login/oauth/access_token";
    options.UserInformationEndpoint = "https://api.github.com/user";
    // Local integration tests use a fake provider; production endpoints are fixed.
    if (development && configuration["GitHub:TestProvider"] is { Length: > 0 } testProvider)
    {
        options.AuthorizationEndpoint = testProvider + "/authorize";
        options.TokenEndpoint = testProvider + "/token";
        options.UserInformationEndpoint = testProvider + "/user";
    }
    options.UsePkce = true;
    options.SaveTokens = false;
    options.Scope.Add("public_repo");
    options.CorrelationCookie.Path = "/admin";
    options.CorrelationCookie.SameSite = SameSiteMode.Lax;
    options.CorrelationCookie.SecurePolicy = development ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    options.Events.OnCreatingTicket = async context =>
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, context.Options.UserInformationEndpoint);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", context.AccessToken);
        request.Headers.UserAgent.ParseAdd("awa-site-admin/1.0");
        using var response = await context.Backchannel.SendAsync(request, context.HttpContext.RequestAborted);
        response.EnsureSuccessStatusCode();
        using var user = JsonDocument.Parse(await response.Content.ReadAsStringAsync(context.HttpContext.RequestAborted));
        var id = user.RootElement.GetProperty("id").ToString();
        if (id != ownerId) throw new UnauthorizedAccessException("This GitHub account cannot administer the website.");
        context.Identity!.AddClaim(new Claim(ClaimTypes.NameIdentifier, id));
        context.Identity.AddClaim(new Claim(ClaimTypes.Name, user.RootElement.GetProperty("login").GetString()!));
        context.HttpContext.Session.SetString("github_token", context.AccessToken!);
    };
    options.Events.OnRemoteFailure = context =>
    {
        context.HttpContext.Session.Clear();
        context.HandleResponse();
        context.Response.Redirect("/admin/?error=login");
        return Task.CompletedTask;
    };
});
builder.Services.AddAuthorization(options => options.AddPolicy("Owner", policy =>
    policy.AddAuthenticationSchemes(CookieAuthenticationDefaults.AuthenticationScheme)
        .RequireAuthenticatedUser().RequireClaim(ClaimTypes.NameIdentifier, ownerId)));
builder.Services.AddHttpClient<GitHubPublisher>(client =>
{
    client.BaseAddress = new Uri(development && configuration["GitHub:TestProvider"] is { Length: > 0 } provider
        ? provider + "/" : "https://api.github.com/");
    client.Timeout = TimeSpan.FromSeconds(30);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("awa-site-admin/1.0");
    client.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
});
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = 429;
    options.AddFixedWindowLimiter("admin", limiter =>
    {
        limiter.PermitLimit = 30;
        limiter.Window = TimeSpan.FromMinutes(1);
        limiter.QueueLimit = 0;
    });
});

var app = builder.Build();
app.UseForwardedHeaders();
app.Use(async (context, next) =>
{
    if (!development && context.Request.Host.Host != siteUri.Host)
    { context.Response.StatusCode = 400; return; }
    context.Response.Headers.CacheControl = "no-store";
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["Referrer-Policy"] = "no-referrer";
    context.Response.Headers["Content-Security-Policy"] = "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' https:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
    try { await next(); }
    catch (PublishException exception)
    { context.Response.StatusCode = exception.Status; await context.Response.WriteAsJsonAsync(new { error = exception.Message }); }
    catch (AntiforgeryValidationException)
    { context.Response.StatusCode = 400; await context.Response.WriteAsJsonAsync(new { error = "页面验证已过期，请刷新后重试。" }); }
    catch (BadHttpRequestException exception)
    { context.Response.StatusCode = exception.StatusCode; await context.Response.WriteAsJsonAsync(new { error = "上传内容过大或格式无效。" }); }
    catch (InvalidDataException)
    { context.Response.StatusCode = 400; await context.Response.WriteAsJsonAsync(new { error = "上传内容过大或格式无效。" }); }
    catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException)
    { context.Response.StatusCode = 502; await context.Response.WriteAsJsonAsync(new { error = "GitHub 暂时无法连接。请检查提交记录后再重试，避免重复发布。" }); }
});
app.UseSession();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

app.MapGet("/admin/health", () => Results.Ok(new { status = "ok", githubConfigured = ready }));
app.MapGet("/admin/", () => Results.File(Path.Combine(app.Environment.ContentRootPath, "wwwroot", "index.html"), "text/html"));
app.MapGet("/admin/assets/{file}", (string file) => file switch
{
    "admin.js" => Results.File(Path.Combine(app.Environment.ContentRootPath, "wwwroot", file), "text/javascript"),
    "admin.css" => Results.File(Path.Combine(app.Environment.ContentRootPath, "wwwroot", file), "text/css"),
    _ => Results.NotFound()
});
app.MapGet("/admin/login", () => ready
    ? Results.Challenge(new AuthenticationProperties { RedirectUri = "/admin/" }, ["GitHub"])
    : Results.Json(new { error = "尚未配置 GitHub OAuth App，请完成服务器配置。" }, statusCode: 503))
    .RequireRateLimiting("admin");
app.MapGet("/admin/api/session", (HttpContext context, IAntiforgery antiforgery) =>
    Results.Ok(new
    {
        configured = ready,
        authenticated = context.User.Identity?.IsAuthenticated == true && context.Session.GetString("github_token") != null,
        username = context.User.Identity?.Name,
        csrfToken = antiforgery.GetAndStoreTokens(context).RequestToken
    }));

var api = app.MapGroup("/admin/api").RequireAuthorization("Owner").RequireRateLimiting("admin");
api.MapPost("/logout", async (HttpContext context, IAntiforgery antiforgery) =>
{
    await antiforgery.ValidateRequestAsync(context);
    context.Session.Clear();
    await context.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
    return Results.Ok(new { loggedOut = true });
});
api.MapGet("/posts", async (HttpContext context, GitHubPublisher publisher) =>
    Results.Ok(await publisher.ListAsync(RequireToken(context), context.RequestAborted)));
api.MapGet("/deployments", async (HttpContext context, GitHubPublisher publisher) =>
    Results.Ok(await publisher.DeploymentsAsync(RequireToken(context), context.RequestAborted)));
api.MapPost("/preview", async (HttpContext context, IAntiforgery antiforgery) =>
{
    await antiforgery.ValidateRequestAsync(context);
    var form = await context.Request.ReadFormAsync(context.RequestAborted);
    var post = await BlogDocument.FromFormAsync(form, context.RequestAborted);
    return Results.Ok(new { post.Html, post.Title, post.Excerpt });
});
api.MapPost("/posts", async (HttpContext context, IAntiforgery antiforgery, GitHubPublisher publisher) =>
{
    await antiforgery.ValidateRequestAsync(context);
    var form = await context.Request.ReadFormAsync(context.RequestAborted);
    var post = await BlogDocument.FromFormAsync(form, context.RequestAborted);
    return Results.Ok(await publisher.PublishAsync(RequireToken(context), post,
        form["indexSha"].ToString(), form["replace"] == "true", context.RequestAborted));
});
app.Run();

static string RequireToken(HttpContext context) => context.Session.GetString("github_token")
    ?? throw new PublishException(401, "登录已过期，请重新登录 GitHub。");
