using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using MimeKit;

namespace AwaIdentity;

public sealed class EmailAccount
{
    [Key] public required string Email { get; set; }
    public required string Subject { get; set; }
    public long CreatedAt { get; set; }
}

public sealed class EmailChallenge
{
    [Key] public required string Email { get; set; }
    public required string Id { get; set; }
    public required string CodeHash { get; set; }
    public long ExpiresAt { get; set; }
    public long LastSent { get; set; }
    public int Attempts { get; set; }
    public bool Used { get; set; }
    public long Day { get; set; }
    public int DailyCount { get; set; }
}

public sealed class EmailLoginException(int status, string message) : Exception(message)
{ public int Status { get; } = status; }

public sealed class VerificationMail(IConfiguration configuration, IWebHostEnvironment environment)
{
    public bool Configured => !string.IsNullOrWhiteSpace(configuration["Mail:Username"])
        && !string.IsNullOrWhiteSpace(configuration["Mail:AuthorizationCode"]);

    public async Task SendAsync(string email, string code, CancellationToken cancellation)
    {
        if (!Configured) throw new EmailLoginException(503, "邮箱注册暂未启用，请先填写服务器邮箱配置。");
        var sender = EmailCodes.Normalize(configuration["Mail:Username"]!);
        if (!environment.IsDevelopment() && !sender.EndsWith("@qq.com", StringComparison.Ordinal))
            throw new EmailLoginException(503, "请配置有效的 QQ 发件邮箱。");
        var message = new MimeMessage();
        message.From.Add(new MailboxAddress("awaqwq233 统一登录", sender));
        message.To.Add(new MailboxAddress("", email));
        message.Subject = "awaqwq233 注册 / 登录验证码";
        message.Body = new TextPart("plain") { Text = $"你的验证码：{code}\n\n10 分钟内有效，只能使用一次。首次验证会注册本站邮箱账号。\n如果不是你发起的请求，请忽略本邮件。不要向任何人透露验证码。" };
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
        deadline.CancelAfter(TimeSpan.FromSeconds(20));
        using var smtp = new SmtpClient { Timeout = 20000 };
        // The unencrypted fake SMTP is loopback-only and inaccessible in production.
        if (environment.IsDevelopment() && int.TryParse(configuration["Mail:TestSmtpPort"], out var port))
            await smtp.ConnectAsync("127.0.0.1", port, SecureSocketOptions.None, deadline.Token);
        else
            await smtp.ConnectAsync("smtp.qq.com", 465, SecureSocketOptions.SslOnConnect, deadline.Token);
        await smtp.AuthenticateAsync(sender, configuration["Mail:AuthorizationCode"]!, deadline.Token);
        await smtp.SendAsync(message, deadline.Token);
        await smtp.DisconnectAsync(true, deadline.Token);
    }
}

public sealed class EmailCodes(AuthDbContext database, VerificationMail mail)
{
    private static readonly PasswordHasher<object> Hasher = new();

    public static string Normalize(string value)
    {
        var email = value.Trim().ToLowerInvariant();
        if (email.Length > 254 || !Regex.IsMatch(email, @"^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$"))
            throw new EmailLoginException(400, "请输入有效的邮箱地址。");
        return email;
    }

    public static async Task EnsureTablesAsync(IServiceProvider services)
    {
        await using var scope = services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AuthDbContext>();
        // Add only new tables to existing OpenIddict databases; never recreate or replace their data.
        await database.Database.ExecuteSqlRawAsync("""
            CREATE TABLE IF NOT EXISTS "EmailAccounts" ("Email" TEXT NOT NULL PRIMARY KEY, "Subject" TEXT NOT NULL, "CreatedAt" INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS "EmailChallenges" ("Email" TEXT NOT NULL PRIMARY KEY, "Id" TEXT NOT NULL, "CodeHash" TEXT NOT NULL,
                "ExpiresAt" INTEGER NOT NULL, "LastSent" INTEGER NOT NULL, "Attempts" INTEGER NOT NULL, "Used" INTEGER NOT NULL,
                "Day" INTEGER NOT NULL, "DailyCount" INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS "EmailSendBudget" ("Day" INTEGER NOT NULL PRIMARY KEY, "Count" INTEGER NOT NULL);
            """);
    }

    public async Task<string> SendAsync(string value, CancellationToken cancellation)
    {
        var email = Normalize(value);
        if (!mail.Configured) throw new EmailLoginException(503, "邮箱注册暂未启用，请先填写服务器邮箱配置。");
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var day = now / 86400;
        var id = Convert.ToHexString(RandomNumberGenerator.GetBytes(24));
        var code = RandomNumberGenerator.GetInt32(1000000).ToString("D6", CultureInfo.InvariantCulture);
        var hash = Hasher.HashPassword(null!, code);
        await using (var transaction = await database.Database.BeginTransactionAsync(cancellation))
        {
            var updated = await database.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "EmailChallenges" ("Email","Id","CodeHash","ExpiresAt","LastSent","Attempts","Used","Day","DailyCount")
                VALUES ({email},{id},{hash},{now + 600},{now},0,0,{day},1)
                ON CONFLICT("Email") DO UPDATE SET "Id"=excluded."Id","CodeHash"=excluded."CodeHash","ExpiresAt"=excluded."ExpiresAt",
                    "LastSent"=excluded."LastSent","Attempts"=0,"Used"=0,"Day"=excluded."Day",
                    "DailyCount"=CASE WHEN "Day"=excluded."Day" THEN "DailyCount"+1 ELSE 1 END
                WHERE "LastSent" <= {now - 60} AND ("Day" != {day} OR "DailyCount" < 10);
                """, cancellation);
            if (updated != 1) throw new EmailLoginException(429, "发送过于频繁。请至少间隔 60 秒，每个邮箱每天最多 10 次。");
            var budget = await database.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "EmailSendBudget" ("Day","Count") VALUES ({day},1)
                ON CONFLICT("Day") DO UPDATE SET "Count"="Count"+1 WHERE "Count" < 100;
                """, cancellation);
            if (budget != 1) throw new EmailLoginException(429, "今天的邮件发送额度已用完，请明天再试。");
            await transaction.CommitAsync(cancellation);
        }
        try { await mail.SendAsync(email, code, cancellation); }
        catch (Exception exception) when (exception is not EmailLoginException)
        {
            // Delivery outcome may be uncertain, so invalidate this code and retain the send budget.
            await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE \"EmailChallenges\" SET \"Used\"=1 WHERE \"Email\"={email} AND \"Id\"={id};", CancellationToken.None);
            throw new EmailLoginException(502, "验证码暂时无法发送，请稍后重试或使用 GitHub 登录。");
        }
        return id;
    }

    public async Task<EmailAccount> VerifyAsync(string email, string id, string code, CancellationToken cancellation)
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        await using var transaction = await database.Database.BeginTransactionAsync(cancellation);
        var challenge = await database.EmailChallenges.SingleOrDefaultAsync(item => item.Email == email, cancellation);
        if (challenge == null || challenge.Id != id || challenge.Used || challenge.ExpiresAt <= now || challenge.Attempts >= 5)
            throw new EmailLoginException(400, "验证码无效或已过期，请重新获取。");
        challenge.Attempts++;
        var valid = Regex.IsMatch(code, "^[0-9]{6}$") && Hasher.VerifyHashedPassword(null!, challenge.CodeHash, code) != PasswordVerificationResult.Failed;
        if (!valid)
        {
            await database.SaveChangesAsync(cancellation);
            await transaction.CommitAsync(cancellation);
            throw new EmailLoginException(400, "验证码错误，请重新输入。累计错误 5 次后需重新获取。");
        }
        challenge.Used = true;
        var account = await database.EmailAccounts.SingleOrDefaultAsync(item => item.Email == email, cancellation);
        if (account == null)
        {
            account = new EmailAccount { Email = email, Subject = "email:" + Guid.NewGuid().ToString("N"), CreatedAt = now };
            database.EmailAccounts.Add(account);
        }
        await database.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);
        return account;
    }
}
