using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Pejvak.Business.Migrations;

// Use provider mappings rather than embedding either SQLite or PostgreSQL type names.
[DbContext(typeof(SiteDb)), Migration("20261225000100_InitialPublication")]
public sealed class InitialPublication : Migration
{
    protected override void Up(MigrationBuilder migration)
    {
        migration.CreateTable("Revisions", t => new
        {
            Version = t.Column<int>(nullable: false),
            At = t.Column<DateTime>(nullable: false),
            Actor = t.Column<string>(nullable: false),
            Action = t.Column<string>(nullable: false),
            Document = t.Column<string>(nullable: false)
        }, constraints: t => t.PrimaryKey("PK_Revisions", x => x.Version));
        migration.CreateIndex("IX_Revisions_Action_Version", "Revisions", new[] { "Action", "Version" });
    }
    protected override void Down(MigrationBuilder migration) => migration.DropTable("Revisions");
}

[DbContext(typeof(SiteDb))]
public sealed class SiteDbModelSnapshot : ModelSnapshot
{
    protected override void BuildModel(ModelBuilder modelBuilder)
    {
        var revision = modelBuilder.Entity("Pejvak.Business.Revision");
        revision.Property<int>("Version").ValueGeneratedNever();
        revision.Property<DateTime>("At");
        revision.Property<string>("Actor").IsRequired();
        revision.Property<string>("Action").IsRequired();
        revision.Property<string>("Document").IsRequired();
        revision.HasKey("Version");
        revision.HasIndex("Action", "Version");
        revision.ToTable("Revisions");
    }
}
