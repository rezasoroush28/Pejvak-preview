using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Pejvak.Storage;

namespace Pejvak.Business;

// A different library root keeps even a known lesson GUID out of the public /media route.
public sealed class LessonVideos([FromKeyedServices(LessonVideos.Key)] IMediaLibrary library, IDataProtectionProvider protection)
{
    public const string Key = "lesson-videos";
    private const string Cookie = "Pejvak.Playback";
    private string? browser;

    public IReadOnlyList<Asset> List() => library.List();

    public async Task<IResult> Upload(HttpContext ctx)
    {
        if (!ctx.Request.HasFormContentType) return Results.BadRequest();
        var data = await ctx.Request.ReadFormAsync();
        if (data.Files.GetFile("file") is not { } file || data["approved"] != "true")
            throw new ArgumentException("فایل و مجوز پخش ویدیوی درس را بررسی کنید.");
        await using var input = file.OpenReadStream();
        var asset = await library.SaveAsync(input, data["name"].ToString(), "", "", null, ctx.RequestAborted);
        return Results.Ok(new { asset.Id, asset.Name });
    }

    private ITimeLimitedDataProtector Tickets(string id) => protection.CreateProtector("Pejvak.LessonPlayback.v1", id).ToTimeLimitedDataProtector();

    public string Source(HttpContext ctx, bool preview, string pageId, string video)
    {
        ctx.Response.Headers.CacheControl = "private,no-store";
        browser ??= ctx.Request.Cookies[Cookie];
        if (!Guid.TryParseExact(browser, "N", out _))
        {
            browser = Guid.NewGuid().ToString("N");
            ctx.Response.Cookies.Append(Cookie, browser, new CookieOptions
            {
                HttpOnly = true, Secure = ctx.Request.IsHttps, SameSite = SameSiteMode.Strict, Path = "/"
            });
        }
        var ticket = Tickets(browser).Protect($"{(preview ? "draft" : "public")}:{pageId}:{video}", TimeSpan.FromHours(2));
        return "/cms/play/" + ticket;
    }

    public async Task<IResult> Play(HttpContext ctx, Publishing pub, string ticket)
    {
        ctx.Response.Headers.CacheControl = "private,no-store";
        ctx.Response.Headers["Cross-Origin-Resource-Policy"] = "same-origin";
        ctx.Response.Headers["X-Robots-Tag"] = "noindex";
        var id = ctx.Request.Cookies[Cookie];
        if (!Guid.TryParseExact(id, "N", out _) || ticket.Length > 1024) return Results.NotFound();
        string[] parts;
        try { parts = Tickets(id).Unprotect(ticket).Split(':'); }
        catch (CryptographicException) { return Results.NotFound(); }
        if (parts.Length != 3 || !Guid.TryParseExact(parts[2], "D", out var video)) return Results.NotFound();
        var preview = parts[0] == "draft";
        if (preview && ctx.User.Identity?.IsAuthenticated != true) return Results.NotFound();

        // Check the current snapshot on each range request, including after an unpublish or a restore.
        var revision = await (preview ? pub.Latest : pub.Published).FirstAsync(ctx.RequestAborted);
        var page = revision.Read().Pages.Find(p => p.Visible && p.Kind == "lesson" && p.Id == parts[1]);
        if (page?.Lesson?.Steps.Any(s => s.Video == parts[2]) != true || library.Open(video) is not { } media)
            return Results.NotFound();
        return Results.Stream(media.Content, media.Type, enableRangeProcessing: true);
    }
}
