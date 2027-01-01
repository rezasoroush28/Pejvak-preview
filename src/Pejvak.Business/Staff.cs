using System.Security.Claims;
using System.Security.Cryptography;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Pejvak.Business;

public static class Staff
{
    public const int ManagerPort = 5198;

    public static void AddStaff(this IServiceCollection services, IConfiguration config, bool development, bool shareManager)
    {
        var admin = config["Admin:Password"];
        var editor = config["Editor:Password"];
        if ((!development || shareManager) && (string.IsNullOrWhiteSpace(admin) || admin.Length < 14))
            throw new InvalidOperationException("Configure Admin__Password with at least 14 characters before startup.");
        if (!string.IsNullOrEmpty(editor) && (editor.Length < 14 || editor == admin || string.IsNullOrWhiteSpace(editor)))
            throw new InvalidOperationException("Set a unique Editor__Password of at least 14 characters or omit it.");
        var logins = new StaffLogins(admin, editor, shareManager);
        services.AddSingleton(logins);
        var secure = development ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
        services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(o =>
        {
            o.Cookie.Name = "Pejvak.Staff";
            o.Cookie.HttpOnly = true;
            o.Cookie.SameSite = SameSiteMode.Strict;
            o.Cookie.SecurePolicy = secure;
            o.LoginPath = "/admin/login";
            o.ExpireTimeSpan = TimeSpan.FromHours(4);
            o.SlidingExpiration = false;
            o.Events.OnValidatePrincipal = context =>
            {
                var manager = context.Principal?.IsInRole("manager") == true;
                if (manager != logins.ManagerRequest(context.HttpContext) ||
                    (manager && context.Principal?.FindFirst("share")?.Value != logins.ShareId))
                    context.RejectPrincipal();
                return Task.CompletedTask;
            };
            o.Events.OnRedirectToLogin = context =>
            {
                if (context.Request.Path.StartsWithSegments("/admin/api")) context.Response.StatusCode = 401;
                else context.Response.Redirect("/admin/login");
                return Task.CompletedTask;
            };
            o.Events.OnRedirectToAccessDenied = context => { context.Response.StatusCode = 403; return Task.CompletedTask; };
        });
        services.AddAuthorization(o =>
        {
            o.AddPolicy("Publisher", policy => policy.RequireRole("admin"));
            o.AddPolicy("PublishSite", policy => policy.RequireRole("admin", "manager"));
        });
        services.AddAntiforgery(o =>
        {
            o.HeaderName = "X-CSRF";
            o.Cookie.SecurePolicy = secure;
            o.Cookie.SameSite = SameSiteMode.Strict;
        });
        services.AddRateLimiter(o =>
        {
            o.RejectionStatusCode = 429;
            o.AddPolicy("login", c => RateLimitPartition.GetFixedWindowLimiter(c.Connection.RemoteIpAddress, _ =>
                new FixedWindowRateLimiterOptions { PermitLimit = 8, Window = TimeSpan.FromMinutes(1) }));
        });
    }

    public static void MapStaff(this WebApplication app)
    {
        if (app.Services.GetRequiredService<StaffLogins>().ManagerPassword != null)
        {
            app.MapGet("/admin/manager-access", (HttpContext ctx, StaffLogins logins) =>
            {
                if (ctx.Connection.LocalPort != 5196) return Results.NotFound();
                return Results.Text($"Manager login: manager\nTemporary password: {logins.ManagerPassword}\nSend privately. Stop sharing to revoke access.");
            }).RequireAuthorization("Publisher");
        }
        app.MapGet("/admin/login", (HttpContext ctx, IAntiforgery antiforgery, StaffLogins logins) =>
        {
            if (ctx.User.Identity?.IsAuthenticated == true) return Results.Redirect("/admin");
            var token = antiforgery.GetAndStoreTokens(ctx).RequestToken;
            var manager = logins.ManagerRequest(ctx);
            var hint = !logins.Ready ? "برای شروع، در قسمت Manage User Secrets پروژهٔ Pejvak.Web کلید Admin:Password را با دست‌کم ۱۴ نویسه تنظیم کنید و برنامه را دوباره اجرا کنید."
                : ctx.Request.Query.ContainsKey("retry") ? "نام کاربری یا گذرواژه درست نیست."
                : manager ? "با گذرواژهٔ موقت مدیر وارد شوید." : "با حساب مدیریت یا ویرایشگر وارد شوید.";
            return Results.Content($$"""
                <!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
                <title>ورود به مدیریت پژواک</title><link rel="icon" href="/assets/03-violet.svg">
                <style>@font-face{font-family:V;src:url(/assets/Vazirmatn-Regular.woff2)}*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;background:#112e2b;color:#faf4e9;font:16px/1.8 V,Tahoma,sans-serif}main{width:min(88%,400px);padding:40px 0}img{width:56px}p,a{color:#bee3d7}input,button{display:block;font:inherit;width:100%;border-radius:10px;border:1px solid #769890;padding:10px 14px;margin:5px 0 18px}input{background:#193a35;color:white;direction:ltr}button{background:#a6ead1;color:#112e2b;cursor:pointer;margin-top:28px}:focus-visible{outline:3px solid #f9d27d;outline-offset:3px}</style>
                <main><img src="/assets/03-violet.svg" alt=""><h1>مدیریت پژواک</h1><p role="status">{{hint}}</p>
                <form method="post" action="/admin/login"><input type="hidden" name="__RequestVerificationToken" value="{{token}}">
                <label>نام کاربری<input name="username" autocomplete="username" value="{{(manager ? "manager" : "admin")}}" required></label>
                <label>گذرواژه<input type="password" name="password" autocomplete="current-password" required></label>
                <button>ورود به میز کار</button></form><a href="/">بازگشت به سایت</a></main></html>
                """, "text/html; charset=utf-8");
        });
        app.MapPost("/admin/login", async (HttpContext ctx, StaffLogins logins, IAntiforgery tokens) =>
        {
            if (!await tokens.IsRequestValidAsync(ctx)) return Results.BadRequest();
            var form = await ctx.Request.ReadFormAsync();
            var user = form["username"].ToString();
            if (logins.ManagerRequest(ctx) != (user == "manager") || !logins.Valid(user, form["password"].ToString()))
                return Results.Redirect("/admin/login?retry");
            List<Claim> claims = [new(ClaimTypes.Name, user), new(ClaimTypes.Role, user)];
            if (user == "manager") claims.Add(new("share", logins.ShareId));
            await ctx.SignInAsync(new ClaimsPrincipal(new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme)));
            return Results.Redirect("/admin");
        }).RequireRateLimiting("login");
    }

    private sealed class StaffLogins
    {
        private readonly PasswordHasher<string> hasher = new();
        private readonly Dictionary<string, string> hashes = [];
        public bool Ready => hashes.ContainsKey("admin");
        public string? ManagerPassword { get; }
        public string ShareId { get; } = Guid.NewGuid().ToString("N");
        public bool ManagerRequest(HttpContext ctx) => ManagerPassword != null && ctx.Connection.LocalPort == ManagerPort;
        public StaffLogins(string? admin, string? editor, bool shareManager)
        {
            if (!string.IsNullOrWhiteSpace(admin) && admin.Length >= 14) hashes["admin"] = hasher.HashPassword("admin", admin);
            if (!string.IsNullOrEmpty(editor)) hashes["editor"] = hasher.HashPassword("editor", editor);
            if (shareManager)
            {
                ManagerPassword = Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
                hashes["manager"] = hasher.HashPassword("manager", ManagerPassword);
            }
        }
        public bool Valid(string user, string password) => hashes.TryGetValue(user, out var hash)
            && hasher.VerifyHashedPassword(user, hash, password) != PasswordVerificationResult.Failed;
    }
}
