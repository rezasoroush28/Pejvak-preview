using AngleSharp.Html.Parser;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.StaticFiles;
using Pejvak.Storage;

namespace Pejvak.Business;

public sealed class PublicWebsite;

public static class Website
{
    public static void MapWebsite(this WebApplication app, string edition)
    {
        var site = app.MapGroup("").WithMetadata(new PublicWebsite());
        // Never serve template HTML directly: an unpublished page must also disappear at /index.html aliases.
        var types = new FileExtensionContentTypeProvider();
        foreach (var file in Directory.EnumerateFiles(edition, "*", SearchOption.AllDirectories)
                     .Where(f => Path.GetExtension(f) is ".css" or ".js" or ".woff2" or ".svg" or ".jpg" or ".jpeg" or ".png" or ".webp"))
            Asset("/" + Path.GetRelativePath(edition, file).Replace('\\', '/'), file);
        foreach (var name in new[] { "public.js", "public.css", "practice.js", "practice.css" })
            Asset("/cms/" + name, Path.Combine(AppContext.BaseDirectory, "Public", name));

        void Asset(string route, string file)
        {
            if (types.TryGetContentType(file, out var type))
                site.MapMethods(route, ["HEAD", "GET"], () => Results.File(file, type));
        }

        site.MapMethods("/media/{id:guid}", ["HEAD", "GET"], (Guid id, IMediaLibrary library) =>
            library.Open(id) is { } media ? Results.Stream(media.Content, media.Type, enableRangeProcessing: true) : Results.NotFound());
        site.MapMethods("/cms/play/{ticket}", ["HEAD", "GET"], (HttpContext ctx, Publishing pub, string ticket) => pub.Videos.Play(ctx, pub, ticket));

        foreach (var tool in new[] { "piano", "guitar" })
        {
            using var doc = new HtmlParser().ParseDocument(File.ReadAllText(Path.Combine(edition, "instruments", tool, "index.html")));
            var style = tool == "guitar" ? "<link rel=\"stylesheet\" href=\"/instruments/guitar/guitar.css\">" : "";
            var html = $$"""
                <!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
                <title>{{doc.Title}}</title><link rel="stylesheet" href="/studio.css">{{style}}
                <style>body{margin:0} #studio{border:0;padding:12px 4px}</style>
                <script defer src="/studio.js"></script><body data-instrument="{{tool}}">{{doc.QuerySelector("#studio")!.OuterHtml}}</body></html>
                """;
            site.MapGet("/tools/" + tool, () => Results.Content(html, "text/html; charset=utf-8"));
        }

        app.MapGet("/preview/{**path}", (HttpContext ctx, Publishing pub, SiteRenderer renderer) =>
            Render(ctx, ctx.Request.Path.Value!["/preview".Length..], pub, renderer, true)).RequireAuthorization();
        site.MapGet("/{**path}", (HttpContext ctx, Publishing pub, SiteRenderer renderer) =>
            Render(ctx, ctx.Request.Path.Value!, pub, renderer, false));
    }

    private static async Task<IResult> Render(HttpContext ctx, string path, Publishing pub, SiteRenderer renderer, bool preview)
    {
        if (path.Length == 0 || !path.EndsWith('/') && !path.EndsWith("/index.html"))
        {
            if (path.Contains('.') || path.StartsWith("//")) return Results.NotFound();
            path += "/";
        }
        var revision = await (preview ? pub.Latest : pub.Published).FirstAsync(ctx.RequestAborted);
        var html = renderer.Render(revision.Read(), path, preview, (id, video) => pub.Videos.Source(ctx, preview, id, video));
        return html is null ? Results.NotFound() : Results.Content(html, "text/html; charset=utf-8");
    }
}
