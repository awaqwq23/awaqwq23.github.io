using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace AwaIdentity;

public sealed class LoginController(EmailCodes codes, VerificationMail mail, IDataProtectionProvider protection,
    IAntiforgery antiforgery, IConfiguration configuration) : Controller
{
    private ITimeLimitedDataProtector ChallengeProtector => protection.CreateProtector("awa.email.login.v1").ToTimeLimitedDataProtector();
    private sealed record EmailTicket(string Email, string Id, string ReturnUrl);

    [HttpGet("~/login")]
    public IActionResult Login(string returnUrl = "/auth/")
    {
        if (!SafeReturn(returnUrl)) return BadRequest("登录返回地址无效。");
        return Page(returnUrl);
    }

    [HttpGet("~/login/github")]
    public IActionResult GitHub(string returnUrl = "/auth/")
    {
        if (!SafeReturn(returnUrl)) return BadRequest("登录返回地址无效。");
        if (string.IsNullOrWhiteSpace(configuration["GitHub:ClientId"]) || string.IsNullOrWhiteSpace(configuration["GitHub:ClientSecret"]))
            return Page(returnUrl, error: "GitHub 登录暂未配置，请使用邮箱验证码或稍后再试。", status: 503);
        return Challenge(new AuthenticationProperties { RedirectUri = returnUrl }, "GitHubIdentity");
    }

    [HttpPost("~/login/email/send")]
    [EnableRateLimiting("email-send")]
    public async Task<IActionResult> Send(string email, string returnUrl = "/auth/")
    {
        await antiforgery.ValidateRequestAsync(HttpContext);
        if (!SafeReturn(returnUrl)) return BadRequest("登录返回地址无效。");
        try
        {
            var normalized = EmailCodes.Normalize(email ?? "");
            var id = await codes.SendAsync(normalized, HttpContext.RequestAborted);
            var ticket = ChallengeProtector.Protect(JsonSerializer.Serialize(new EmailTicket(normalized, id, returnUrl)), TimeSpan.FromMinutes(10));
            return Page(returnUrl, normalized, ticket);
        }
        catch (EmailLoginException exception) { return Page(returnUrl, error: exception.Message, status: exception.Status); }
    }

    [HttpPost("~/login/email/verify")]
    [EnableRateLimiting("email-verify")]
    public async Task<IActionResult> Verify(string challenge, string code)
    {
        await antiforgery.ValidateRequestAsync(HttpContext);
        EmailTicket ticket;
        try { ticket = JsonSerializer.Deserialize<EmailTicket>(ChallengeProtector.Unprotect(challenge ?? ""))!; }
        catch (Exception exception) when (exception is CryptographicException or JsonException or ArgumentException)
        { return Page("/auth/", error: "验证码页面无效或已过期，请重新获取。", status: 400); }
        if (ticket == null || !SafeReturn(ticket.ReturnUrl)) return BadRequest("验证码页面无效。");
        try
        {
            var account = await codes.VerifyAsync(ticket.Email, ticket.Id, code ?? "", HttpContext.RequestAborted);
            // Email identities remain separate from GitHub identities, even when their verified emails match.
            var identity = new ClaimsIdentity([
                new Claim(Claims.Subject, account.Subject), new Claim(ClaimTypes.Name, "邮箱用户"),
                new Claim(Claims.Email, account.Email), new Claim(Claims.EmailVerified, "true", ClaimValueTypes.Boolean)
            ], CookieAuthenticationDefaults.AuthenticationScheme);
            await HttpContext.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity), new AuthenticationProperties());
            return LocalRedirect(ticket.ReturnUrl);
        }
        catch (EmailLoginException exception)
        { return Page(ticket.ReturnUrl, ticket.Email, challenge, exception.Message, exception.Status); }
    }

    private bool SafeReturn(string url) => url.Length <= 8192 && !url.Any(char.IsControl) && Url.IsLocalUrl(url)
        && (url == "/auth/" || url.StartsWith("/auth/connect/authorize?", StringComparison.Ordinal));

    private ContentResult Page(string returnUrl, string email = "", string? challenge = null, string? error = null, int status = 200)
    {
        string Encode(string value) => HtmlEncoder.Default.Encode(value);
        var token = antiforgery.GetAndStoreTokens(HttpContext);
        var csrf = $"<input type=hidden name=\"{Encode(token.FormFieldName)}\" value=\"{Encode(token.RequestToken!)}\">";
        var github = "/auth/login/github" + QueryString.Create("returnUrl", returnUrl);
        var disabled = mail.Configured ? "" : " disabled";
        var verify = challenge == null ? "" : $"""
            <section><h2>输入验证码</h2><p>验证码已发送至 {Encode(email)}，10 分钟内有效。</p>
            <form method=post action=/auth/login/email/verify>{csrf}<input type=hidden name="challenge" value="{Encode(challenge)}">
            <label>六位验证码<input name=code inputmode=numeric autocomplete=one-time-code pattern="[0-9]+" minlength=6 maxlength=6 required autofocus></label>
            <button>验证并继续</button></form></section>
            """;
        return new ContentResult { StatusCode = status, ContentType = "text/html; charset=utf-8", Content = $"""
            <!doctype html><html lang=zh-CN><head><meta charset=UTF-8><meta name=viewport content="width=device-width,initial-scale=1">
            <title>注册 / 登录 · awaqwq233</title><link rel=stylesheet href=/auth/assets/auth.css></head><body><main>
            <h1>注册 / 登录</h1><p>首次通过邮箱验证码验证会自动注册；以后使用验证码登录，无需密码。</p>
            {(error == null ? "" : $"<p role=alert class=error>{Encode(error)}</p>")}
            {verify}
            <section><h2>邮箱验证码</h2><form method=post action=/auth/login/email/send>{csrf}
            <input type=hidden name="returnUrl" value="{Encode(returnUrl)}">
            <label>邮箱地址<input name=email type=email autocomplete=email maxlength=254 value="{Encode(email)}" required{disabled}></label>
            <button{disabled}>发送验证码</button></form><p class=muted>{(mail.Configured ? "60 秒内不可重复发送；验证码请勿转发给他人。" : "邮箱验证码尚未启用，请稍后再试。")}</p></section>
            <section><h2>GitHub 登录</h2><a class=button href="{Encode(github)}">使用 GitHub 登录</a></section>
            <p><a href=/>个人主页</a> · <a href=/admin/>博客后台</a></p></main></body></html>
            """ };
    }
}
