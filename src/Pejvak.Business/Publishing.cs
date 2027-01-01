using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace Pejvak.Business;

public sealed class Revision
{
    public int Version { get; init; }
    public DateTime At { get; init; } = DateTime.UtcNow;
    public required string Actor { get; init; }
    public required string Action { get; init; }
    public required string Document { get; init; }
    public Site Read() => JsonSerializer.Deserialize<Site>(Document, JsonSerializerOptions.Web)!;
}

public sealed class SiteDb(DbContextOptions<SiteDb> options) : DbContext(options)
{
    public DbSet<Revision> Revisions => Set<Revision>();
    protected override void OnModelCreating(ModelBuilder builder)
    {
        var revisions = builder.Entity<Revision>();
        revisions.HasKey(r => r.Version);
        revisions.Property(r => r.Version).ValueGeneratedNever();
        revisions.HasIndex(r => new { r.Action, r.Version });
    }
}

public sealed class StaleRevision : Exception;

public sealed class Publishing(SiteDb db, SiteRenderer renderer, Catalog media, LessonVideos videos)
{
    public LessonVideos Videos => videos;
    public HomeTemplateDefaults TemplateDefaults() => renderer.TemplateDefaults();
    public IQueryable<Revision> Latest => db.Revisions.AsNoTracking().OrderByDescending(r => r.Version);
    public IQueryable<Revision> Published => Latest.Where(r => r.Action == "publish");

    public async Task InitializeAsync(bool migrateAndSeed = true)
    {
        if (!migrateAndSeed)
        {
            if ((await db.Database.GetPendingMigrationsAsync()).Any())
                throw new InvalidOperationException("Apply approved PostgreSQL migrations before starting Pejvak production.");
            if (!await Published.AnyAsync())
                throw new InvalidOperationException("Import an approved published revision before starting Pejvak production.");
            return;
        }

        await db.Database.MigrateAsync();
        if (!await db.Revisions.AnyAsync())
            await AppendAsync(0, "system", "publish", renderer.Seed());
    }

    public async Task AppendAsync(int version, string actor, string action, Site? input = null, int? source = null)
    {
        var current = await Latest.FirstOrDefaultAsync();
        if ((current?.Version ?? 0) != version) throw new StaleRevision();
        var site = input ?? (action == "restore"
            ? (await Latest.SingleOrDefaultAsync(r => r.Version == source))?.Read() : current?.Read());
        if (site == null) throw new ArgumentException("نسخه پیدا نشد.");
        SiteRules.Validate(site, media.All(), videos.List().Select(a => a.Id.ToString()).ToHashSet(), action == "publish");
        var document = JsonSerializer.Serialize(site, JsonSerializerOptions.Web);
        if (document.Length > 4_000_000) throw new ArgumentException("حجم محتوای سایت بیش از حد مجاز است.");

        // Two writers on the same snapshot contend for exactly one primary key.
        db.Revisions.Add(new Revision { Version = version + 1, Actor = actor, Action = action, Document = document });
        try { await db.SaveChangesAsync(); }
        catch (DbUpdateException)
        {
            if (await db.Revisions.AnyAsync(r => r.Version == version + 1)) throw new StaleRevision();
            throw;
        }
    }
}
