using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Pejvak.Business;
using Pejvak.Storage;

var builder = WebApplication.CreateBuilder(args);
var development = builder.Environment.IsDevelopment();
var pcPreview = builder.Configuration.GetValue<bool>("PcPreview");
var shareManager = pcPreview && builder.Configuration.GetValue<bool>("ShareManager");
var edition = Path.Combine(AppContext.BaseDirectory, "Edition");
var data = builder.Configuration["DataRoot"] ?? Path.Combine(builder.Environment.ContentRootPath, "App_Data");
var postgres = builder.Configuration.GetConnectionString("Site");
var requiredDatabase = builder.Configuration["Pejvak:RequiredDatabase"];
if (!string.IsNullOrEmpty(requiredDatabase) || development && !string.IsNullOrWhiteSpace(postgres))
{
    if (string.IsNullOrWhiteSpace(postgres))
        throw new InvalidOperationException("Configure the PostgreSQL connection for the selected Pejvak profile.");
    var connection = new NpgsqlConnectionStringBuilder(postgres);
    if (development && connection.Database == "pejvak_prod")
        throw new InvalidOperationException("Development cannot use the Pejvak production database.");
    if (!string.IsNullOrEmpty(requiredDatabase) &&
        (requiredDatabase != (development ? "pejvak_dev" : "pejvak_prod") ||
         connection.Database != requiredDatabase || connection.SslMode != SslMode.VerifyFull))
        throw new InvalidOperationException("The Pejvak profile requires its assigned PostgreSQL database and SSL Mode=VerifyFull.");
}
var managedProduction = requiredDatabase == "pejvak_prod";
var services = builder.Services;
builder.WebHost.ConfigureKestrel(k =>
{
    k.Limits.MaxRequestBodySize = 34 * 1024 * 1024;
    if (!pcPreview) return;
    k.Listen(System.Net.IPAddress.Loopback, 5196);
    k.Listen(System.Net.IPAddress.Loopback, 5197);
    if (shareManager) k.Listen(System.Net.IPAddress.Loopback, Staff.ManagerPort);
});
services.AddDataProtection().SetApplicationName("Pejvak").PersistKeysToFileSystem(Directory.CreateDirectory(Path.Combine(data, "keys")));
services.AddStaff(builder.Configuration, development, shareManager);
services.ConfigureHttpJsonOptions(o => o.SerializerOptions.RespectNullableAnnotations = true);
services.AddDbContext<SiteDb>(options =>
{
    if (string.IsNullOrEmpty(postgres)) options.UseSqlite(new Microsoft.Data.Sqlite.SqliteConnectionStringBuilder { DataSource = Path.Combine(data, "site.db") }.ToString());
    else options.UseNpgsql(postgres, db => db.EnableRetryOnFailure(3, TimeSpan.FromSeconds(2), ["57P01"]));
});
services.AddSingleton<IMediaLibrary>(new LocalMediaLibrary(Path.Combine(data, "media")));
services.AddKeyedSingleton<IMediaLibrary>(LessonVideos.Key, new LocalMediaLibrary(Path.Combine(data, "lessons"), "video/mp4"));
services.AddScoped<LessonVideos>();
services.AddSingleton(sp => new Catalog(sp.GetRequiredService<IMediaLibrary>(), edition));
services.AddScoped(sp =>
{
    var media = new Lazy<IReadOnlyList<Asset>>(sp.GetRequiredService<IMediaLibrary>().List);
    return new SiteRenderer(edition) { MediaType = url => media.Value.FirstOrDefault(a => a.Url == url)?.Type };
});
services.AddScoped<Publishing>();
var app = builder.Build();
if (builder.Configuration["TrustedProxy"] is { Length: > 0 } proxy)
{
    var forwarding = new ForwardedHeadersOptions
    {
        ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto
    };
    forwarding.KnownIPNetworks.Clear();
    forwarding.KnownProxies.Clear();
    forwarding.KnownProxies.Add(System.Net.IPAddress.Parse(proxy));
    app.UseForwardedHeaders(forwarding);
}
await using (var scope = app.Services.CreateAsyncScope())
    await scope.ServiceProvider.GetRequiredService<Publishing>().InitializeAsync(migrateAndSeed: !managedProduction);

app.UseExceptionHandler(handler => handler.Run(c => Results.Problem(statusCode: 500, title: "خطای موقت سرویس").ExecuteAsync(c)));
if (pcPreview)
{
    app.UseRouting();
    app.Use(async (ctx, next) =>
    {
        // Only the PC listener can serve staff routes. Never infer it from forwarded headers.
        if (ctx.Connection.LocalPort == 5196 && ctx.Request.Host == new HostString("127.0.0.1", 5196))
        {
            await next();
            return;
        }
        var manager = shareManager && ctx.Connection.LocalPort == Staff.ManagerPort;
        var staffPath = ctx.Request.Path.StartsWithSegments("/admin") || ctx.Request.Path.StartsWithSegments("/preview");
        var publicRoute = ctx.GetEndpoint()?.Metadata.GetMetadata<PublicWebsite>() != null && !staffPath;
        if (!(manager && (staffPath || publicRoute) || ctx.Connection.LocalPort == 5197 && publicRoute))
        {
            ctx.Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }
        // Dev Tunnels terminates HTTPS. Never select a staff listener from forwarded headers.
        if (manager) ctx.Request.Scheme = "https";
        ctx.Response.Headers["X-Robots-Tag"] = "noindex, nofollow";
        ctx.Response.Headers.CacheControl = "no-store";
        await next();
    });
}
app.Use(async (ctx, next) =>
{
    var headers = ctx.Response.Headers;
    headers.XContentTypeOptions = "nosniff";
    headers["Referrer-Policy"] = "same-origin";
    headers.ContentSecurityPolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'";
    if (ctx.Request.Path.StartsWithSegments("/admin") || ctx.Request.Path.StartsWithSegments("/preview"))
    {
        headers.CacheControl = "private,no-store";
        headers["X-Robots-Tag"] = "noindex, nofollow";
    }
    await next();
});
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapStaff();
app.MapEditor();
app.MapWebsite(edition);
app.MapGet("/health/live", () => Results.Ok());
app.MapGet("/health/ready", async (SiteDb db) => await db.Database.CanConnectAsync() ? Results.Ok() : Results.StatusCode(503));
app.Run();

public partial class Program;
