using System.Text.RegularExpressions;
using AngleSharp.Dom;

namespace Pejvak.Business;

public sealed partial class SiteRenderer(string editionRoot)
{
    public Func<string, string?>? MediaType { get; init; }

    public string? Render(Site site, string path, bool preview, Func<string, string, string> videoSource)
    {
        if (path.EndsWith("/index.html", StringComparison.Ordinal)) path = path[..^10];
        var home = path == "/";
        var archive = path == "/magazine/";
        var page = home || archive ? null : site.Pages.FirstOrDefault(p => p.Visible && p.Url == path && IsSlug(p.Slug));
        if (!home && !archive && page == null) return null;

        var folder = home ? "" : "magazine";
        var original = page?.Blocks.FirstOrDefault(b => b.Visible && b.Kind == "original");
        if (original != null && Originals.TryGetValue(page!.Id, out var trusted)) folder = trusted;
        else original = null;

        using var doc = Template(folder);
        var view = new View(doc, site, preview ? "/preview" : "", MediaType, videoSource);
        view.Prepare(folder);
        if (home) view.Home();
        else if (archive) view.Archive();
        else view.Detail(page!, original);
        view.PracticeAssets();
        return "<!doctype html>\n" + doc.DocumentElement!.OuterHtml;
    }

    private static bool IsSlug(string slug) => Regex.IsMatch(slug, @"\A[a-z0-9-]+(?:/[a-z0-9-]+)*\z");
    private static bool Color(string value) => Regex.IsMatch(value, @"\A#[0-9A-Fa-f]{6}\z");

    // A document and its indexes belong to one render, never to the shared renderer.
    private sealed partial class View(IDocument doc, Site site, string prefix, Func<string, string?>? mediaType, Func<string, string, string> videoSource)
    {
        private readonly Dictionary<string, Page> pages = site.Pages.Where(p => p.Visible && IsSlug(p.Slug)).ToDictionary(p => p.Id);
        private readonly List<Section> sections = site.Sections.Where(s => s.Visible).ToList();
        private Brand Brand => site.Brand;
        private string Name => (Brand.Subtitle + " " + Brand.Name).Trim();
        private string Magazine => "مجلهٔ " + Brand.Name;
        private IEnumerable<Page> Articles => site.Pages.Where(p => p.Kind == "article" && pages.ContainsKey(p.Id));
        private IEnumerable<Page> Selected(Block block) => block.Items.Where(pages.ContainsKey).Select(id => pages[id]);
        private IElement Get(string selector) => doc.QuerySelector(selector)!;

        private IElement Add(IElement parent, string tag, string? classes = null, string? text = null)
        {
            var node = doc.CreateElement(tag);
            if (classes != null) node.ClassName = classes;
            if (text != null) node.TextContent = text;
            parent.AppendChild(node);
            return node;
        }

        private static bool Media(string src) =>
            Regex.IsMatch(src, @"\A/assets/(?:mini/)?[A-Za-z0-9_-]+\.(jpg|jpeg|svg|png|webp)\z") ||
            (src.StartsWith("/media/", StringComparison.Ordinal) && src.Length == 43 && Guid.TryParseExact(src[7..], "D", out _));

        private static void Image(IElement image, string src, string alt)
        {
            if (!Media(src)) { image.Remove(); return; }
            image.SetAttribute("src", src);
            image.SetAttribute("alt", alt);
        }

        private void Artwork(IElement parent, string src, string alt)
        {
            if (!Media(src)) return;
            var type = src.StartsWith("/media/", StringComparison.Ordinal) ? mediaType?.Invoke(src) : null;
            var tag = type?.Split('/')[0] switch { "audio" => "audio", "video" => "video", _ => "img" };
            var node = Add(parent, tag, "cms-media");
            node.SetAttribute("src", src);
            if (tag == "img") node.SetAttribute("alt", alt);
            else
            {
                node.SetAttribute("controls", "");
                node.SetAttribute("preload", "metadata");
                node.SetAttribute("aria-label", alt);
            }
        }

        private IElement? Tool(IElement parent, string tool)
        {
            if (tool == "setar") return Practice(parent, new Lesson
            {
                Instrument = "setar", Bpm = 60, Sequence = ["C4", "D4", "Dk4", "C4", "-", "Dk4", "C4", "-"]
            }, "چهار سیم، یک سه‌تار", "روی یک سیم بزن یا انگشتت را از روی چند سیم بکش. نزدیک خرک، سمت راست کاسه، صدا روشن‌تر است.");
            if (tool is not ("piano" or "guitar")) return null;
            var frame = Add(parent, "iframe", "cms-studio");
            frame.SetAttribute("title", tool == "piano" ? "پیانوی تعاملی" : "گیتار تعاملی");
            frame.SetAttribute("src", "/tools/" + tool);
            return frame;
        }

        // Keep fixed control and SVG IDs unique even when a section happens to use the same name.
        private static string Anchor(string id) => id switch
        {
            "home" or "title" or "open-menu" or "motion" or "sound" or "surface" or "keys" or
            "learn" or "discover" or "kids" or "featured" or "course-list" or "free-lessons" or "class-list" or "catalog" or "all-families" or "ages" or "age-tip" or
            "latest" or "previous-story" or "next-story" or "story-range" or "guide" or "adults" or "orff" or
            "contact" or "links" or "navigation" or "lookup" or "query" or "matches" or "arrow" or "menu" or
            "search" or "close" or "silent" or "pause" or "play" or "touch" => "section_" + id,
            _ when id.StartsWith("i-", StringComparison.Ordinal) => "section_" + id,
            _ => id
        };

        private string? Target(string target)
        {
            if (target is "/" or "/magazine/") return prefix + target;
            if (target.StartsWith("page:", StringComparison.Ordinal) && pages.TryGetValue(target[5..], out var page))
                return prefix + page.Url;
            if (target.StartsWith('#'))
            {
                var id = target[1..];
                if (id is "home" or "contact" ||
                    (id is "guide" or "adults" && sections.Any(s => s.Kind == "journal")) ||
                    (id == "orff" && sections.Any(s => s.Kind == "events")))
                    return prefix + "/" + target;
                if (sections.Any(s => s.Id == id)) return prefix + "/#" + Anchor(id);
            }
            if (target.StartsWith("https://", StringComparison.OrdinalIgnoreCase) && Uri.TryCreate(target, UriKind.Absolute, out var uri)
                && uri.Scheme == "https" && uri.Host.Length > 0) return target;
            return Regex.IsMatch(target, @"\Atel:\+?[0-9() -]+\z") ? target : null;
        }

        private IEnumerable<(Link Link, string Href)> Links(IEnumerable<Link> links)
        {
            foreach (var link in links)
                if (link.Visible && Target(link.Target) is { } href) yield return (link, href);
        }

        private static string Style(Link link) => link.Style is "outline" or "primary" ? "cms-" + link.Style : "cms-plain";

        private void Actions(IElement parent, IEnumerable<Link> links)
        {
            foreach (var (link, href) in Links(links))
                Add(parent, "a", Style(link), link.Label).SetAttribute("href", href);
        }

        private static void Colors(IElement element, Block block)
        {
            var style = Color(block.Background) ? "background-color:" + block.Background + ";" : "";
            if (Color(block.Color)) style += "color:" + block.Color + ";--cms-copy:" + block.Color;
            if (style.Length > 0) element.SetAttribute("style", style);
        }

        private void Extras(IElement node, Block block, bool collection = true)
        {
            Artwork(node, block.Media, block.Title);
            Tool(node, block.Tool);
            if (collection)
            {
                var items = block.Kind == "journal" && block.Items.Count == 0 ? Articles.Take(5) : Selected(block);
                if (items.Any()) Cards(Add(node, "ul", "story-grid cms-collection"), items);
            }
        }

        private void BlockContent(IElement node, Block block)
        {
            Colors(node, block);
            if (block.Title.Length > 0) Add(node, "h2", text: block.Title);
            if (block.Text.Length > 0) Add(node, "p", "cms-text", block.Text);
            Extras(node, block);
            if (Links(block.Links).Any()) Actions(Add(node, "div", "cms-actions"), block.Links);
        }

        private static void Duration(IElement time, Page page, bool card = false)
        {
            var minutes = Math.Max(1, page.Minutes);
            time.SetAttribute("datetime", $"PT{minutes}M");
            time.TextContent = string.Concat(minutes.ToString().Select(c => (char)('۰' + c - '0'))) + (card ? " دقیقه مطالعه" : " دقیقه");
        }

        private void Cards(IElement list, IEnumerable<Page> items, bool archive = false)
        {
            list.TextContent = "";
            foreach (var p in items)
            {
                var a = Add(Add(list, "li"), "a");
                a.SetAttribute("href", prefix + p.Url);
                if (Media(p.Cover))
                {
                    var img = Add(a, "img");
                    Image(img, p.Cover, p.Alt);
                    img.SetAttribute("width", "1200");
                    img.SetAttribute("height", "800");
                    if (archive && list.ChildElementCount == 1) img.SetAttribute("fetchpriority", "high");
                    else img.SetAttribute("loading", "lazy");
                }
                if (p.Kind == "lesson" && p.Lesson is { } lesson)
                    Add(a, "span", "lesson-label", LessonLabel(lesson));
                Add(a, archive ? "h2" : "h3", text: p.Title);
                if (p.Summary.Length > 0) Add(a, "p", text: p.Summary);
                if (p.Kind == "article") Duration(Add(a, "time"), p, true);
                if (p.Kind == "lesson") Add(a, "span", "lesson-go", "شروع آموزش ←");
            }
        }

        public void Prepare(string folder)
        {
            var root = new Uri("https://edition.invalid/" + folder + (folder.Length > 0 ? "/" : ""));
            foreach (var node in doc.QuerySelectorAll("link[href], script[src], img[src]"))
            {
                var attribute = node.LocalName == "link" ? "href" : "src";
                node.SetAttribute(attribute, new Uri(root, node.GetAttribute(attribute)!).AbsolutePath);
            }
            var icon = Get("link[rel=icon]");
            if (Media(Brand.Logo)) icon.SetAttribute("href", Brand.Logo);
            else icon.Remove();
            foreach (var brand in doc.QuerySelectorAll(".identity, .brand, .mark"))
            {
                brand.SetAttribute("href", prefix + "/");
                brand.SetAttribute("aria-label", Name);
                Image(brand.QuerySelector("img")!, Brand.Logo, "");
                if (brand.QuerySelector("span") is { } span)
                {
                    span.TextContent = Brand.Name;
                    brand.QuerySelector("small")!.TextContent = Brand.Subtitle;
                }
                else brand.LastChild!.TextContent = Brand.Name;
            }
            var font = Brand.Font is "Vazirmatn" or "Shabnam" ? Brand.Font : "Pejvak Siah";
            var style = $"--cms-font:'{font}';";
            if (Color(Brand.Background)) style += $"--forest:{Brand.Background};";
            if (Color(Brand.Color)) style += $"--ivory:{Brand.Color};";
            if (Color(Brand.Accent)) style += $"--mint:{Brand.Accent};";
            doc.DocumentElement!.SetAttribute("style", style);
            if (folder.StartsWith("instruments/", StringComparison.Ordinal) || folder.StartsWith("magazine/", StringComparison.Ordinal))
                Stylesheet("/magazine/stories.css");
            Stylesheet("/cms/public.css");
            var js = doc.QuerySelector("script[src='/home.js']") ?? Add(doc.Head!, "script");
            js.SetAttribute("src", "/cms/public.js");
            js.SetAttribute("defer", "");
            if (prefix.Length > 0)
            {
                var robots = doc.QuerySelector("meta[name=robots]") ?? Add(doc.Head!, "meta");
                robots.SetAttribute("name", "robots");
                robots.SetAttribute("content", "noindex,nofollow");
            }
        }

        private void Stylesheet(string href)
        {
            var link = Add(doc.Head!, "link");
            link.SetAttribute("rel", "stylesheet");
            link.SetAttribute("href", href);
        }
    }
}
