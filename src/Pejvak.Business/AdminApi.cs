using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Pejvak.Storage;

namespace Pejvak.Business;

public static class AdminApi
{
    private record Edit(int Version, Site? Site, int? Source);

    public static void MapEditor(this WebApplication app)
    {
        var admin = app.MapGroup("/admin").RequireAuthorization();
        foreach (var (name, mime) in new[] { ("admin.html", "text/html"), ("admin.css", "text/css"), ("admin.js", "text/javascript") })
        {
            var path = Path.Combine(AppContext.BaseDirectory, "Editor", name);
            admin.MapGet(name == "admin.html" ? "" : "/" + name, () => Results.File(path, mime + "; charset=utf-8"));
        }
        admin.MapGet("/api/state", (HttpContext ctx, Publishing pub, IAntiforgery csrf, Catalog catalog) => State(ctx, pub, csrf, catalog));
        admin.MapGet("/api/lesson-examples", () => Results.Ok(new { pages = LessonExamples.Pages() }));
        var writes = admin.MapGroup("");
        writes.AddEndpointFilter(async (ctx, next) =>
        {
            var http = ctx.HttpContext;
            if (!await http.RequestServices.GetRequiredService<IAntiforgery>().IsRequestValidAsync(http))
                return Results.BadRequest(new { error = "نشست تازه‌ای باز کنید و دوباره تلاش کنید." });
            try { return await next(ctx); }
            catch (StaleRevision) { return Results.Conflict(new { error = "نسخه تغییر کرده است؛ ویرایش شما ذخیره نشد. نسخهٔ تازه را بررسی کنید." }); }
            catch (ArgumentException e) { return Results.UnprocessableEntity(new { error = e.Message }); }
        });
        writes.MapPost("/api/lesson-video", (HttpContext ctx, LessonVideos videos) => videos.Upload(ctx)).RequireAuthorization("Publisher");
        writes.MapPost("/logout", async (HttpContext ctx) =>
        {
            await Microsoft.AspNetCore.Authentication.AuthenticationHttpContextExtensions.SignOutAsync(ctx);
            return Results.Ok(new { });
        });
        foreach (var action in new[] { "save", "restore", "publish" })
        {
            var route = writes.MapPost("/api/" + action, async (Edit edit, HttpContext ctx, Publishing pub, IAntiforgery csrf, Catalog catalog) =>
            {
                if (action == "save" && edit.Site == null) return Results.BadRequest();
                await pub.AppendAsync(edit.Version, ctx.User.Identity!.Name!, action, action == "save" ? edit.Site : null, edit.Source);
                // A concurrent save must not become the draft this client is about to publish.
                return await State(ctx, pub, csrf, catalog, edit.Version + 1);
            });
            if (action == "publish") route.RequireAuthorization("PublishSite");
        }
        writes.MapPost("/api/media", async (HttpContext ctx, IMediaLibrary library, Publishing pub, IAntiforgery csrf, Catalog catalog, CancellationToken ct) =>
        {
            if (!ctx.Request.HasFormContentType) return Results.BadRequest();
            var data = await ctx.Request.ReadFormAsync(ct);
            var file = data.Files.GetFile("file");
            if (file != null && data["approved"] != "true") throw new ArgumentException("مجوز انتشار عمومی رسانه را تأیید کنید.");
            await using var stream = file?.OpenReadStream();
            await library.SaveAsync(stream, data["name"].ToString(), data["alt"].ToString(), data["tags"].ToString(), data["url"], ct);
            return await State(ctx, pub, csrf, catalog);
        }).RequireAuthorization("Publisher");
    }

    private static async Task<IResult> State(HttpContext ctx, Publishing pub, IAntiforgery csrf, Catalog catalog, int version = int.MaxValue)
    {
        var current = await pub.Latest.FirstAsync(r => r.Version <= version);
        var history = await pub.Latest.Where(r => r.Version <= current.Version).Take(60)
            .Select(r => new { r.Version, r.At, r.Actor, r.Action }).ToListAsync();
        return Results.Ok(new
        {
            site = current.Read(), current.Version, history,
            templateDefaults = pub.TemplateDefaults(),
            lessonVideos = pub.Videos.List().Select(a => new { a.Id, a.Name }),
            publishedVersion = await pub.Published.Where(r => r.Version <= current.Version).Select(r => r.Version).FirstAsync(),
            canPublish = ctx.User.IsInRole("admin") || ctx.User.IsInRole("manager"), canUpload = ctx.User.IsInRole("admin"),
            token = csrf.GetAndStoreTokens(ctx).RequestToken, media = catalog.All()
        });
    }
}
