using AngleSharp.Dom;
using AngleSharp.Html.Parser;

namespace Pejvak.Business;

public sealed partial class SiteRenderer
{
    // These are the only detail templates. Neither the request path nor a saved slug is a filename.
    private static readonly Dictionary<string, string> Originals = new()
    {
        ["piano"] = "instruments/piano",
        ["guitar"] = "instruments/guitar",
        ["piano-start"] = "magazine/piano/start",
        ["piano-digital-or-acoustic"] = "magazine/piano/digital-or-acoustic",
        ["piano-coordination"] = "magazine/piano/coordination",
        ["piano-timeline"] = "magazine/piano/timeline",
        ["piano-adults"] = "magazine/piano/adults",
        ["guitar-start"] = "magazine/guitar/start",
        ["guitar-types"] = "magazine/guitar/types",
        ["guitar-buying"] = "magazine/guitar/buying",
        ["guitar-chords"] = "magazine/guitar/chords",
        ["guitar-rhythm"] = "magazine/guitar/rhythm"
    };

    private IDocument Template(string folder) => new HtmlParser().ParseDocument(
        File.ReadAllText(Path.Combine(editionRoot, folder, "index.html")));

    private static IHtmlCollection<IElement> CopyNodes(IDocument doc) => doc.QuerySelectorAll(
        ".answer, .copy section h2, .copy section p, .copy section li, .copy caption, .copy th, .copy td, " +
        ".story h2, .story p, .story li, .guidance h2, .guidance p, .guidance summary");

    private static string CopyLine(IElement node) => node.TextContent.Trim().ReplaceLineEndings(" ");

    public Site Seed()
    {
        using var home = Template("");
        using var archive = Template("magazine");
        if (home.QuerySelector("#lookup label") == null || home.QuerySelector(".paths05") == null)
            throw new InvalidDataException("Edition/index.html is not the Pejvak homepage. Clean and rebuild the Web project.");
        List<Link> Links(string selector) => home.QuerySelectorAll(selector).Select(a => new Link
        {
            Label = a.QuerySelector("small") is { } sub
                ? a.FirstChild!.TextContent.Trim() + " | " + sub.TextContent : a.TextContent.Trim(),
            Target = a.GetAttribute("href") switch
            {
                "magazine/index.html" => "/magazine/",
                "#course-list" => "#courses",
                var href => href!
            },
            Style = a.Id switch
            {
                "learn" => "primary", "discover" => "outline",
                _ => a.ClassList.Contains("cta") || a.ParentElement!.ClassList.Contains("journal-head")
                    ? "primary" : "plain"
            }
        }).ToList();

        var site = new Site
        {
            Menu = [.. Links("#navigation nav a"), .. Links("#links a[href*='/Student/Login']")],
            Buttons = Links(".paths05 a")
        };
        foreach (var node in home.QuerySelectorAll("main > section.pad"))
        {
            var kind = node.ClassList.First();
            site.Sections.Add(new Section
            {
                Id = node.Id!, Kind = kind, Title = node.QuerySelector("h2")!.TextContent,
                Text = node.QuerySelector("h2 + p")?.TextContent ?? "",
                Items = kind switch
                {
                    "courses" => ["piano", "guitar", "setar"], "children" => ["under-seven", "seven-plus"], _ => []
                },
                Links = Links(kind switch
                {
                    "courses" => ".modes a, .paths.instruments a, #catalog",
                    "journal" => ".journal-head a",
                    "events" => ".events > div > a",
                    _ => $"#{node.Id} a"
                })
            });
        }

        foreach (var id in new[] { "piano", "guitar" })
        {
            using var doc = Template(Originals[id]);
            var image = doc.QuerySelector(".intro img")!;
            site.Pages.Add(new Page
            {
                Id = id, Kind = "instrument", Slug = Originals[id],
                Title = doc.QuerySelector("h1")!.LastChild!.TextContent.Trim(),
                Summary = doc.QuerySelector(".intro p")!.TextContent,
                Cover = "/assets/" + id + ".jpg", Alt = image.GetAttribute("alt")!,
                Blocks = [new() { Kind = "tool", Tool = id }, Original(doc)]
            });
        }

        foreach (var card in archive.QuerySelectorAll(".story-grid a"))
        {
            var slug = "magazine/" + card.GetAttribute("href")![..^"/index.html".Length];
            var id = Originals.Single(pair => pair.Value == slug).Key;
            using var doc = Template(Originals[id]);
            var image = card.QuerySelector("img")!;
            site.Pages.Add(new Page
            {
                Id = id, Kind = "article", Slug = slug, Title = card.QuerySelector("h2")!.TextContent,
                Summary = card.QuerySelector("p")!.TextContent, Cover = image.GetAttribute("src")![2..],
                Alt = image.GetAttribute("alt")!, Minutes = int.Parse(card.QuerySelector("time")!.GetAttribute("datetime")![2..^1]),
                Blocks = [Original(doc)]
            });
        }

        site.Pages.Add(Children("under-seven", "زیر ۷ سال", "یک بار آرام و یک بار بلند دست بزنید و به نوبت تکرار کنید."));
        site.Pages.Add(Children("seven-plus", "۷ سال به بالا", "یک ریتم چهار ضربی بسازید و از کودکتان بخواهید پایان آن را تغییر دهد."));
        site.Pages.AddRange(LessonExamples.Pages());
        return site;

        static Block Original(IDocument doc) => new()
        {
            Kind = "original", Text = string.Join('\n', CopyNodes(doc).Select(CopyLine))
        };

        Page Children(string id, string title, string summary) => new()
        {
            Id = id, Slug = "children/" + id, Kind = "children", Title = title, Summary = summary,
            Blocks = [new() { Title = "بازی با ریتم", Text = "نام کودکتان را به هجاها تقسیم کنید و برای هر هجا یک ضربه بزنید.",
                Links = Links(".children .links a") }]
        };
    }
}
