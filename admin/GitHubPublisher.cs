using System.Net;
using System.Net.Http.Headers;
using System.Text.Json.Nodes;

namespace SiteAdmin;

public sealed class GitHubPublisher(HttpClient client)
{
    // Fixed repository and branch: a form submission cannot target another repository or path.
    private const string Repository = "repos/awaqwq23/awaqwq23.github.io/";

    private async Task<JsonNode> SendAsync(string token, HttpMethod method, string path,
        object? body, CancellationToken cancellation)
    {
        using var request = new HttpRequestMessage(method, Repository + path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body != null) request.Content = JsonContent.Create(body);
        using var response = await client.SendAsync(request, cancellation);
        if (response.StatusCode is HttpStatusCode.Conflict or HttpStatusCode.UnprocessableEntity)
            throw new PublishException(409, "仓库刚刚发生更新，请刷新文章列表后重试。没有强制覆盖远端版本。");
        if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
            throw new PublishException(403, "GitHub 授权无效或没有仓库写入权限，请重新登录授权。");
        if (!response.IsSuccessStatusCode) throw new PublishException(502, "GitHub 请求失败，请检查仓库及部署状态后重试。");
        return JsonNode.Parse(await response.Content.ReadAsStringAsync(cancellation))!;
    }

    public async Task<object> ListAsync(string token, CancellationToken cancellation)
    {
        var index = await SendAsync(token, HttpMethod.Get, "contents/public/blog/posts/index.json?ref=main", null, cancellation);
        return new { indexSha = (string)index["sha"]!, posts = ParseIndex(index) };
    }

    public async Task<object> DeploymentsAsync(string token, CancellationToken cancellation)
    {
        var runs = await SendAsync(token, HttpMethod.Get, "actions/workflows/deploy.yml/runs?per_page=5", null, cancellation);
        return runs["workflow_runs"]!.AsArray().Select(run => new
        {
            sha = (string?)run!["head_sha"], status = (string?)run["status"],
            conclusion = (string?)run["conclusion"], url = (string?)run["html_url"]
        }).ToArray();
    }

    public async Task<object> PublishAsync(string token, BlogDocument post, string expectedIndexSha,
        bool replace, CancellationToken cancellation)
    {
        if (string.IsNullOrWhiteSpace(expectedIndexSha)) throw new PublishException(400, "请先加载文章列表。");
        var reference = await SendAsync(token, HttpMethod.Get, "git/ref/heads/main", null, cancellation);
        var head = (string)reference["object"]!["sha"]!;
        var commit = await SendAsync(token, HttpMethod.Get, $"git/commits/{head}", null, cancellation);
        var index = await SendAsync(token, HttpMethod.Get, $"contents/public/blog/posts/index.json?ref={head}", null, cancellation);
        if ((string)index["sha"]! != expectedIndexSha) throw new PublishException(409, "文章列表已更新，请刷新列表后再发布。");
        var posts = ParseIndex(index);
        var url = $"/blog/posts/{post.Slug}.html";
        var existing = posts.FirstOrDefault(item => (string?)item?["url"] == url);
        if (existing != null && !replace) throw new PublishException(409, "相同文章地址已存在。只有勾选更新已有文章后才能替换。");
        if (existing == null && replace) throw new PublishException(409, "该地址没有已有文章，请取消替换选项。");
        if (existing == null)
        {
            var currentTree = await SendAsync(token, HttpMethod.Get,
                $"git/trees/{(string)commit["tree"]!["sha"]!}?recursive=1", null, cancellation);
            if ((bool?)currentTree["truncated"] == true)
                throw new PublishException(409, "仓库文件列表过大，无法安全确认新文章地址。请换一个地址或手动核对仓库。");
            var reserved = new[] { $"public/blog/posts/{post.Slug}.html", $"docs/blog/{post.Slug}.txt", $"docs/blog/{post.Slug}.docx", $"docs/blog/{post.Slug}.md", $"docs/blog/{post.Slug}.markdown" };
            if (currentTree["tree"]!.AsArray().Any(item => reserved.Contains((string?)item?["path"])))
                throw new PublishException(409, "该地址已被仓库内的其他文件占用，请换一个文章地址。");
        }
        if (existing != null) posts.Remove(existing);
        posts.Add(new JsonObject
        {
            ["title"] = post.Title, ["date"] = post.Date, ["category"] = post.Category,
            ["categoryLabel"] = BlogDocument.CategoryLabels[post.Category],
            ["tags"] = new JsonArray(post.Tags.Select(tag => (JsonNode?)JsonValue.Create(tag)).ToArray()),
            ["excerpt"] = post.Excerpt, ["url"] = url
        });
        var sorted = new JsonArray(posts.OrderByDescending(item => (string?)item?["date"])
            .Select(item => item!.DeepClone()).ToArray());
        var source = await SendAsync(token, HttpMethod.Post, "git/blobs",
            new { content = Convert.ToBase64String(post.Source), encoding = "base64" }, cancellation);
        var tree = await SendAsync(token, HttpMethod.Post, "git/trees", new
        {
            base_tree = (string)commit["tree"]!["sha"]!,
            tree = new object[]
            {
                new { path = $"docs/blog/{post.Slug}{post.Extension}", mode = "100644", type = "blob", sha = (string)source["sha"]! },
                new { path = $"public/blog/posts/{post.Slug}.html", mode = "100644", type = "blob", content = post.Html },
                new { path = "public/blog/posts/index.json", mode = "100644", type = "blob", content = sorted.ToJsonString(new() { WriteIndented = true }) + "\n" }
            }
        }, cancellation);
        var published = await SendAsync(token, HttpMethod.Post, "git/commits", new
        { message = $"docs(blog): {(replace ? "update" : "publish")} {post.Slug}", tree = (string)tree["sha"]!, parents = new[] { head } }, cancellation);
        var sha = (string)published["sha"]!;
        await SendAsync(token, HttpMethod.Patch, "git/refs/heads/main", new { sha, force = false }, cancellation);
        return new
        {
            sha, articleUrl = "https://awaqwq233.com" + url,
            pagesUrl = "https://awaqwq23.github.io" + url,
            commitUrl = $"https://github.com/awaqwq23/awaqwq23.github.io/commit/{sha}",
            actionsUrl = "https://github.com/awaqwq23/awaqwq23.github.io/actions/workflows/deploy.yml"
        };
    }

    private static JsonArray ParseIndex(JsonNode index)
    {
        try
        {
            var posts = JsonNode.Parse(Convert.FromBase64String((string)index["content"]!))!.AsArray();
            if (posts.Any(post => post is not JsonObject || post["title"] is not JsonValue title || !title.TryGetValue<string>(out _)
                || post["date"] is not JsonValue date || !date.TryGetValue<string>(out _)
                || post["url"] is not JsonValue url || !url.TryGetValue<string>(out _)))
                throw new PublishException(502, "文章列表包含无效条目，已停止发布以保护原有内容。");
            return posts;
        }
        catch (Exception exception) when (exception is FormatException or System.Text.Json.JsonException or InvalidOperationException)
        { throw new PublishException(502, "仓库中的文章列表格式无效，已停止发布以保护原有内容。"); }
    }
}
