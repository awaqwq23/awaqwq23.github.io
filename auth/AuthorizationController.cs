using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Primitives;
using Microsoft.IdentityModel.Tokens;
using OpenIddict.Abstractions;
using OpenIddict.Server.AspNetCore;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace AwaIdentity;

public sealed class AuthorizationController(
    IOpenIddictApplicationManager applications,
    IOpenIddictAuthorizationManager authorizations,
    IAntiforgery antiforgery) : Controller
{
    private const string ServerScheme = OpenIddictServerAspNetCoreDefaults.AuthenticationScheme;
    private const string CookieScheme = CookieAuthenticationDefaults.AuthenticationScheme;

    [AcceptVerbs("GET", "POST")]
    [Route("~/connect/authorize")]
    public async Task<IActionResult> Authorize()
    {
        var request = HttpContext.GetOpenIddictServerRequest()!;
        var session = await HttpContext.AuthenticateAsync(CookieScheme);
        var forceLogin = request.HasPromptValue(PromptValues.Login) || request.MaxAge == 0
            || (request.MaxAge is > 0 && session.Properties?.IssuedUtc is { } issued
                && DateTimeOffset.UtcNow - issued > TimeSpan.FromSeconds(request.MaxAge.Value));
        if (!session.Succeeded || forceLogin)
        {
            if (request.HasPromptValue(PromptValues.None)) return ProtocolError(Errors.LoginRequired, "Please sign in first.");
            if (forceLogin) await HttpContext.SignOutAsync(CookieScheme);
            var parameters = Request.Query.ToDictionary(pair => pair.Key, pair => pair.Value);
            if (Request.HasFormContentType)
                foreach (var pair in Request.Form) parameters[pair.Key] = pair.Value;
            parameters.Remove("__RequestVerificationToken");
            parameters.Remove("decision");
            if (forceLogin)
            {
                // The upstream login creates a fresh cookie; do not repeat prompt=login on return.
                parameters.Remove("max_age");
                var prompts = request.GetPromptValues().Where(prompt => prompt != PromptValues.Login).ToArray();
                if (prompts.Length == 0) parameters.Remove("prompt");
                else parameters["prompt"] = string.Join(' ', prompts);
            }
            var returnUrl = "/auth/connect/authorize" + QueryString.Create(parameters);
            return LocalRedirect("/auth/login" + QueryString.Create("returnUrl", returnUrl));
        }

        var application = await applications.FindByClientIdAsync(request.ClientId!);
        if (application == null) return ProtocolError(Errors.InvalidClient, "Unknown client.");
        var subject = session.Principal!.FindFirstValue(Claims.Subject)!;
        var applicationId = (await applications.GetIdAsync(application))!;
        object? authorization = null;
        await foreach (var grant in authorizations.FindAsync(subject: subject, client: applicationId,
            status: Statuses.Valid, type: AuthorizationTypes.Permanent, scopes: request.GetScopes()))
            authorization = grant;

        if (HttpMethods.IsPost(Request.Method))
        {
            await antiforgery.ValidateRequestAsync(HttpContext);
            if (Request.Form["decision"] != "allow") return ProtocolError(Errors.AccessDenied, "Authorization was declined.");
        }
        else if (authorization == null || request.HasPromptValue(PromptValues.Consent))
        {
            if (request.HasPromptValue(PromptValues.None)) return ProtocolError(Errors.ConsentRequired, "User consent is required.");
            var display = await applications.GetDisplayNameAsync(application) ?? request.ClientId!;
            var descriptions = request.GetScopes().Select(scope => scope switch
            {
                "openid" => "确认登录身份", "profile" => "读取显示名称", "email" => "读取已验证的邮箱",
                "offline_access" => "在最多 8 小时内保持登录（刷新令牌）", _ => scope
            });
            return Content(FormPage("授权登录", $"应用：{display}\n账号：{session.Principal.Identity?.Name}\n请求权限：{string.Join("、", descriptions)}",
                ["client_id", "redirect_uri", "response_type", "response_mode", "scope", "state", "nonce", "code_challenge", "code_challenge_method", "prompt", "max_age"],
                "<button name=decision value=allow>同意并继续</button><button name=decision value=deny>拒绝</button>"), "text/html");
        }

        var identity = new ClaimsIdentity(TokenValidationParameters.DefaultAuthenticationType, Claims.Name, Claims.Role);
        identity.SetClaim(Claims.Subject, subject);
        identity.SetClaim(Claims.Name, session.Principal.Identity?.Name);
        identity.SetClaim(Claims.PreferredUsername, session.Principal.Identity?.Name);
        identity.SetClaim(Claims.Email, session.Principal.FindFirstValue(Claims.Email));
        if (session.Principal.FindFirstValue(Claims.EmailVerified) == "true") identity.SetClaim(Claims.EmailVerified, true);
        if (session.Properties?.IssuedUtc is { } authenticatedAt) identity.SetClaim(Claims.AuthenticationTime, authenticatedAt.ToUnixTimeSeconds());
        identity.SetScopes(request.GetScopes());
        identity.SetResources("awa-profile");
        authorization ??= await authorizations.CreateAsync(identity, subject, applicationId,
            AuthorizationTypes.Permanent, identity.GetScopes());
        identity.SetAuthorizationId(await authorizations.GetIdAsync(authorization));
        SetDestinations(identity);
        return SignIn(new ClaimsPrincipal(identity), ServerScheme);
    }

    [HttpPost("~/connect/token")]
    public async Task<IActionResult> Token()
    {
        var request = HttpContext.GetOpenIddictServerRequest()!;
        var ticket = await HttpContext.AuthenticateAsync(ServerScheme);
        if (!ticket.Succeeded || ticket.Principal == null)
            return ProtocolError(Errors.InvalidGrant, "The authorization code or refresh token is no longer valid.");
        if (request.IsRefreshTokenGrantType() && request.Scope != null)
        {
            if (request.GetScopes().Any(scope => !ticket.Principal.HasScope(scope)))
                return ProtocolError(Errors.InvalidScope, "Refresh tokens cannot grant additional scopes.");
            ticket.Principal.SetScopes(request.GetScopes());
        }
        SetDestinations(ticket.Principal.Identities.First());
        return SignIn(ticket.Principal, ServerScheme);
    }

    [AcceptVerbs("GET", "POST")]
    [Route("~/connect/userinfo")]
    public async Task<IActionResult> UserInfo()
    {
        var ticket = await HttpContext.AuthenticateAsync(ServerScheme);
        if (!ticket.Succeeded || ticket.Principal == null) return Challenge(ServerScheme);
        var user = ticket.Principal;
        var response = new Dictionary<string, object?> { [Claims.Subject] = user.GetClaim(Claims.Subject) };
        if (user.HasScope(Scopes.Profile))
        {
            response[Claims.Name] = user.GetClaim(Claims.Name);
            response[Claims.PreferredUsername] = user.GetClaim(Claims.PreferredUsername);
        }
        if (user.HasScope(Scopes.Email) && user.GetClaim(Claims.Email) is { } email)
        {
            response[Claims.Email] = email;
            response[Claims.EmailVerified] = user.GetClaim(Claims.EmailVerified) == "true";
        }
        return Ok(response);
    }

    [AcceptVerbs("GET", "POST")]
    [Route("~/connect/logout")]
    public async Task<IActionResult> Logout()
    {
        if (HttpMethods.IsGet(Request.Method))
            return Content(FormPage("退出统一登录", "退出当前浏览器的统一登录会话。已签发的应用令牌需由应用撤销，或等待过期。",
                ["client_id", "post_logout_redirect_uri", "id_token_hint", "state"], "<button>确认退出</button>"), "text/html");
        await antiforgery.ValidateRequestAsync(HttpContext);
        await HttpContext.SignOutAsync(CookieScheme);
        return SignOut(new AuthenticationProperties { RedirectUri = "/auth/" }, ServerScheme);
    }

    private string FormPage(string title, string explanation, string[] retained, string buttons)
    {
        string Encode(string value) => HtmlEncoder.Default.Encode(value);
        IEnumerable<KeyValuePair<string, StringValues>> parameters = Request.HasFormContentType ? Request.Form : Request.Query;
        var fields = string.Concat(parameters.Where(pair => retained.Contains(pair.Key)).SelectMany(pair => pair.Value.Select(value =>
            $"<input type=hidden name=\"{Encode(pair.Key)}\" value=\"{Encode(value ?? "")}\">")));
        var verification = antiforgery.GetAndStoreTokens(HttpContext);
        return $"<!doctype html><html lang=zh-CN><head><meta charset=UTF-8><meta name=viewport content=\"width=device-width,initial-scale=1\"><title>{Encode(title)} · awaqwq233</title><link rel=stylesheet href=/auth/assets/auth.css></head><body><main><h1>{Encode(title)}</h1><p class=details>{Encode(explanation)}</p><form method=post>{fields}<input type=hidden name=\"{Encode(verification.FormFieldName)}\" value=\"{Encode(verification.RequestToken!)}\"><div class=actions>{buttons}</div></form></main></body></html>";
    }

    private IActionResult ProtocolError(string error, string description) => Forbid(new AuthenticationProperties(new Dictionary<string, string?>
    {
        [OpenIddictServerAspNetCoreConstants.Properties.Error] = error,
        [OpenIddictServerAspNetCoreConstants.Properties.ErrorDescription] = description
    }), ServerScheme);

    private static void SetDestinations(ClaimsIdentity identity) => identity.SetDestinations(claim => claim.Type switch
    {
        Claims.Subject or Claims.AuthenticationTime => [Destinations.AccessToken, Destinations.IdentityToken],
        Claims.Name or Claims.PreferredUsername when claim.Subject!.HasScope(Scopes.Profile) => [Destinations.AccessToken, Destinations.IdentityToken],
        Claims.Email or Claims.EmailVerified when claim.Subject!.HasScope(Scopes.Email) => [Destinations.AccessToken, Destinations.IdentityToken],
        _ => []
    });
}
