using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using OpenIddict.Abstractions;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace AwaIdentity;

public sealed class AuthDbContext(DbContextOptions<AuthDbContext> options) : DbContext(options)
{
    public DbSet<EmailAccount> EmailAccounts => Set<EmailAccount>();
    public DbSet<EmailChallenge> EmailChallenges => Set<EmailChallenge>();
}

public sealed record RegisteredClient
{
    public required string ClientId { get; init; }
    public required string DisplayName { get; init; }
    public bool Public { get; init; }
    public string? ClientSecret { get; init; }
    public string[] RedirectUris { get; init; } = [];
    public string[] PostLogoutRedirectUris { get; init; } = [];
    public string[] Scopes { get; init; } = ["openid", "profile"];
    public bool AllowRefreshTokens { get; init; }

    public static RegisteredClient[] Read(string file, bool development)
    {
        var clients = JsonSerializer.Deserialize<RegisteredClient[]>(File.ReadAllText(file),
            new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
            ?? throw new InvalidOperationException("OAuth client configuration is empty.");
        if (clients.Length is < 1 or > 50 || clients.Select(client => client.ClientId).Distinct().Count() != clients.Length)
            throw new InvalidOperationException("OAuth clients must have unique IDs (1 to 50 clients).");
        foreach (var client in clients)
        {
            if (!Regex.IsMatch(client.ClientId, "^[a-z][a-z0-9-]{2,63}$") || client.DisplayName.Length is < 1 or > 100
                || client.RedirectUris.Length is < 1 or > 10 || client.PostLogoutRedirectUris.Length > 10
                || (!client.Public && string.IsNullOrWhiteSpace(client.ClientSecret))
                || (client.Public && client.ClientSecret != null)
                || (!client.Public && client.ClientSecret!.Length < 32)
                || !client.Scopes.Contains("openid")
                || client.Scopes.Any(scope => scope is not "openid" and not "profile" and not "email" and not "offline_access")
                || (!client.AllowRefreshTokens && client.Scopes.Contains("offline_access")))
                throw new InvalidOperationException("Invalid OAuth client configuration (ID, secret, redirects or scopes).");
            foreach (var url in client.RedirectUris.Concat(client.PostLogoutRedirectUris))
                if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.UserInfo != "" || uri.Fragment != ""
                    || url.Contains('*') || (uri.Scheme != "https" && !(development && uri.Scheme == "http" && uri.IsLoopback)))
                    throw new InvalidOperationException("Client redirects must be exact HTTPS URLs (loopback HTTP only in development).");
        }
        if (!development && !OperatingSystem.IsWindows()
            && (File.GetUnixFileMode(file) & (UnixFileMode.GroupRead | UnixFileMode.GroupWrite | UnixFileMode.OtherRead | UnixFileMode.OtherWrite)) != 0)
            throw new InvalidOperationException("OAuth client configuration must not be readable or writable by other users.");
        return clients;
    }

    public static async Task SeedAsync(IServiceProvider services, RegisteredClient[] clients)
    {
        await using var scope = services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AuthDbContext>().Database.EnsureCreatedAsync();
        var manager = scope.ServiceProvider.GetRequiredService<IOpenIddictApplicationManager>();
        foreach (var client in clients)
        {
            var descriptor = new OpenIddictApplicationDescriptor
            {
                ClientId = client.ClientId, DisplayName = client.DisplayName,
                ClientType = client.Public ? ClientTypes.Public : ClientTypes.Confidential,
                ClientSecret = client.ClientSecret, ConsentType = ConsentTypes.Explicit
            };
            descriptor.Permissions.UnionWith([
                Permissions.Endpoints.Authorization, Permissions.Endpoints.Token,
                Permissions.Endpoints.Revocation, Permissions.Endpoints.EndSession,
                Permissions.GrantTypes.AuthorizationCode, Permissions.ResponseTypes.Code
            ]);
            descriptor.Requirements.Add(Requirements.Features.ProofKeyForCodeExchange);
            if (client.AllowRefreshTokens) descriptor.Permissions.Add(Permissions.GrantTypes.RefreshToken);
            foreach (var grantedScope in client.Scopes) descriptor.Permissions.Add(Permissions.Prefixes.Scope + grantedScope);
            foreach (var redirect in client.RedirectUris) descriptor.RedirectUris.Add(new Uri(redirect));
            foreach (var redirect in client.PostLogoutRedirectUris) descriptor.PostLogoutRedirectUris.Add(new Uri(redirect));
            var existing = await manager.FindByClientIdAsync(client.ClientId);
            if (existing == null) await manager.CreateAsync(descriptor);
            else await manager.UpdateAsync(existing, descriptor);
        }
        // Removing a client from the operator's allowlist disables further grants for that client.
        await foreach (var application in manager.ListAsync())
        {
            var id = await manager.GetClientIdAsync(application);
            if (!clients.Any(client => client.ClientId == id))
                await manager.DeleteAsync(application);
        }
    }
}

public static class AuthCertificates
{
    // shortcut: one persistent signing/encryption pair; add overlapping key registration before planned rotation.
    public static X509Certificate2 LoadOrCreate(string directory, string purpose, X509KeyUsageFlags usage)
    {
        var path = Path.Combine(directory, purpose + ".pfx");
        if (!File.Exists(path))
        {
            using var algorithm = RSA.Create(3072);
            var request = new CertificateRequest($"CN=awa {purpose}", algorithm, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
            request.CertificateExtensions.Add(new X509KeyUsageExtension(usage, true));
            using var certificate = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddMinutes(-5), DateTimeOffset.UtcNow.AddYears(2));
            using (var stream = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                stream.Write(certificate.Export(X509ContentType.Pfx, ""));
            if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        }
        var result = X509CertificateLoader.LoadPkcs12FromFile(path, "", X509KeyStorageFlags.EphemeralKeySet);
        if (!result.HasPrivateKey || result.NotAfter.ToUniversalTime() <= DateTime.UtcNow)
            throw new InvalidOperationException("OAuth signing/encryption certificate is missing a private key or has expired.");
        return result;
    }
}
