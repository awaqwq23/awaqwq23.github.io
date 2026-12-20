using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;
using Markdig;
using Markdig.Syntax;
using Markdig.Syntax.Inlines;

namespace SiteAdmin;

public sealed record BlogDocument(string Slug, string Title, string Date, string Category,
    string[] Tags, string Excerpt, string Html, byte[] Source, string Extension)
{
    public static async Task<BlogDocument> FromFormAsync(IFormCollection form, CancellationToken cancellation)
    {
        var slug = form["slug"].ToString().Trim();
        if (!Regex.IsMatch(slug, "^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$"))
            throw new PublishException(400, "文章地址请使用 1—64 位小写英文字母、数字和连字符。");
        var title = form["title"].ToString().Trim();
        if (title.Length is < 1 or > 120) throw new PublishException(400, "标题长度须为 1—120 字。");
        var date = form["date"].ToString();
        if (!DateOnly.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
            throw new PublishException(400, "请选择有效的文章日期。");
        var category = form["category"].ToString();
        if (!CategoryLabels.ContainsKey(category)) throw new PublishException(400, "请选择有效分类。");
        var tags = form["tags"].ToString().Split([',', '，'], StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (tags.Length > 10 || tags.Any(tag => tag.Length > 30)) throw new PublishException(400, "最多 10 个标签，每个不超过 30 字。");
        var file = form.Files.GetFile("file");
        string extension;
        byte[] source;
        string[] paragraphs;
        if (file is { Length: > 0 })
        {
            if (form.Files.Count != 1 || file.Length > 2 * 1024 * 1024) throw new PublishException(400, "请上传一个不超过 2MB 的文件。");
            extension = Path.GetExtension(file.FileName).ToLowerInvariant();
            if (extension is not ".docx" and not ".txt" and not ".md" and not ".markdown") throw new PublishException(400, "支持 Markdown .md/.markdown、Word .docx 和 UTF-8 .txt 文件。");
            using var buffer = new MemoryStream();
            await file.CopyToAsync(buffer, cancellation);
            source = buffer.ToArray();
            paragraphs = extension == ".docx" ? ReadWord(source) : ReadText(source);
        }
        else
        {
            extension = form["format"] == "markdown" ? ".md" : ".txt";
            source = Encoding.UTF8.GetBytes(form["body"].ToString());
            if (source.Length > 2 * 1024 * 1024) throw new PublishException(400, "正文不能超过 2MB。");
            paragraphs = ReadText(source);
        }
        var markdown = extension is ".md" or ".markdown";
        var text = string.Join("\n", paragraphs);
        var plain = (markdown ? Markdown.ToPlainText(text, MarkdownPipeline) : string.Join(" ", paragraphs)).Trim();
        if (plain.Length == 0) throw new PublishException(400, "文章正文不能为空。");
        var excerpt = form["excerpt"].ToString().Trim();
        if (excerpt.Length > 240) throw new PublishException(400, "摘要不能超过 240 字。");
        if (excerpt.Length == 0) excerpt = plain.Length > 100 ? plain[..100] + "……" : plain;
        string Escape(string value) => HtmlEncoder.Default.Encode(value);
        var body = markdown ? RenderMarkdown(text) : string.Join("\n", paragraphs.Select(paragraph => $"<p>{Escape(paragraph).Replace("\n", "<br>").Replace("\t", "&emsp;")}</p>"));
        var html = $"""
            <!doctype html>
            <html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
            <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; img-src 'self' https:; base-uri 'none'; form-action 'none'">
            <meta name="description" content="{Escape(excerpt)}"><title>{Escape(title)} · awaqwq233</title>
            <link rel="stylesheet" href="/blog/posts/article.css"></head><body><main class="page-shell">
            <a class="back-link" href="/#/blog">← 返回博客</a><article><header class="article-header">
            <h1>{Escape(title)}</h1><div class="meta"><time datetime="{date}">{date}</time> · {Escape(CategoryLabels[category])}</div>
            <div class="tags">{string.Join(" ", tags.Select(tag => $"<span class=\"tag\">#{Escape(tag)}</span>"))}</div>
            </header><div class="article-body">{body}</div></article></main></body></html>
            """;
        return new(slug, title, date, category, tags, excerpt, html, source, extension);
    }

    public static readonly IReadOnlyDictionary<string, string> CategoryLabels = new Dictionary<string, string>
    { ["tech"] = "💻 技术", ["life"] = "🌸 生活", ["dev"] = "⚙️ 开发", ["toy"] = "🎮 玩具" };

    // Only these extensions generate HTML. Raw HTML and arbitrary attributes remain disabled.
    private static readonly MarkdownPipeline MarkdownPipeline = new MarkdownPipelineBuilder().UsePipeTables().DisableHtml().Build();

    private static string RenderMarkdown(string text)
    {
        var document = Markdown.Parse(text, MarkdownPipeline);
        static bool SafeUrl(string url, bool image) => !url.Any(char.IsControl) && !url.Contains('\\') && !url.StartsWith("//")
            && Uri.TryCreate(url, UriKind.RelativeOrAbsolute, out var uri)
            && (!uri.IsAbsoluteUri || (image ? uri.Scheme == "https" : uri.Scheme is "https" or "http" or "mailto"));
        foreach (var link in document.Descendants<LinkInline>())
        {
            if (!SafeUrl(link.Url ?? "", link.IsImage))
                throw new PublishException(400, "文章含有不安全的链接。图片须使用 HTTPS 或网站相对地址；链接支持 HTTP、HTTPS 和 mailto。");
        }
        foreach (var link in document.Descendants<AutolinkInline>())
            if (!SafeUrl(link.IsEmail ? "mailto:" + link.Url : link.Url, false))
                throw new PublishException(400, "文章含有不安全的自动链接。");
        return document.ToHtml(MarkdownPipeline);
    }

    private static string[] ReadText(byte[] source)
    {
        try { return new UTF8Encoding(false, true).GetString(source).TrimStart('\uFEFF').Replace("\r\n", "\n").Split('\n'); }
        catch (DecoderFallbackException) { throw new PublishException(400, "文本文件须使用 UTF-8 编码。"); }
    }

    private static string[] ReadWord(byte[] source)
    {
        try
        {
            using var archive = new ZipArchive(new MemoryStream(source));
            var entry = archive.GetEntry("word/document.xml");
            if (entry is null || entry.Length > 4 * 1024 * 1024) throw new PublishException(400, "Word 文件无效或正文过大。");
            using var stream = entry.Open();
            using var reader = XmlReader.Create(stream, new XmlReaderSettings
            { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null, MaxCharactersInDocument = 4 * 1024 * 1024 });
            var document = XDocument.Load(reader);
            XNamespace word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
            return document.Descendants(word + "p").Select(paragraph => string.Concat(paragraph.Descendants()
                .Select(element => element.Name == word + "t" ? element.Value
                    : element.Name == word + "tab" ? "\t"
                    : element.Name == word + "br" || element.Name == word + "cr" ? "\n" : ""))).ToArray();
        }
        catch (Exception exception) when (exception is InvalidDataException or XmlException)
        { throw new PublishException(400, "无法读取 Word 文件，请重新上传有效的 .docx。"); }
    }
}

public sealed class PublishException(int status, string message) : Exception(message)
{ public int Status { get; } = status; }
