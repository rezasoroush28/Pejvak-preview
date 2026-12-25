using System.Text.Json;
using AngleSharp.Dom;

namespace Pejvak.Business;

public sealed partial class SiteRenderer
{
    private sealed partial class View
    {
        public void Archive()
        {
            Get("h1").TextContent = Magazine;
            Get(".foot a").TextContent = "صفحهٔ اصلی " + Brand.Name;
            foreach (var a in doc.QuerySelectorAll("a[href='../index.html']")) a.SetAttribute("href", prefix + "/");
            Cards(Get(".story-grid"), Articles, true);
            Metadata(Magazine + " | راهنماها و تمرین‌های موسیقی", Get(".cover p").TextContent);
        }

        private void Metadata(string title, string summary)
        {
            Get("title").TextContent = title;
            Get("meta[name=description]").SetAttribute("content", summary);
            doc.QuerySelector("meta[property='og:site_name']")?.SetAttribute("content", Magazine);
            doc.QuerySelector("meta[property='og:title']")?.SetAttribute("content", title);
            doc.QuerySelector("meta[property='og:description']")?.SetAttribute("content", summary);
        }

        public void Detail(Page page, Block? original)
        {
            Metadata(page.Title + " | " + (page.Kind == "article" ? Magazine : Name), page.Summary);
            var parent = Get("main");
            IElement[] body = [];
            if (original == null)
            {
                parent.TextContent = "";
                var cover = Add(parent, "div", "cover");
                Add(cover, "h1", text: page.Title);
                if (page.Kind == "article") Duration(Add(cover, "time"), page, true);
                if (page.Summary.Length > 0) Add(cover, "p", "cms-text", page.Summary);
                Artwork(cover, page.Cover, page.Alt);
                var back = page.Kind == "article" ? "/magazine/" : "/";
                foreach (var a in doc.QuerySelectorAll("a[href='../index.html']"))
                {
                    a.SetAttribute("href", prefix + back);
                    a.TextContent = page.Kind == "article" ? Magazine : "صفحهٔ اصلی";
                }
                Get("meta[property='og:site_name']").SetAttribute("content", Name);
            }
            else
            {
                UpdateCopy(original);
                RewriteLinks(page);
                if (page.Id is "piano" or "guitar")
                {
                    Get("script[src='/studio.js']").Remove();
                    Get("#studio").Remove();
                    Get(".intro h1").LastChild!.TextContent = " " + page.Title;
                    Get(".intro p").TextContent = page.Summary;
                    Image(Get(".intro img"), page.Cover, page.Alt);
                    body = parent.Children.Where(n => !n.ClassList.Contains("intro")).ToArray();
                }
                else
                {
                    parent = Get("article");
                    Get(".opening h1").TextContent = page.Title;
                    Get(".crumbs [aria-current]").TextContent = page.Title;
                    Duration(Get(".duration time"), page);
                    Image(Get(".opening img"), page.Cover, page.Alt);
                    body = [Get(".reader")];
                }
                foreach (var node in body) node.Remove();
            }

            if (page.Kind == "article") ArticleMetadata(page);
            else if (doc.QuerySelector("script[type='application/ld+json']") is { } article)
            {
                article.Remove();
                Get("meta[property='og:type']").SetAttribute("content", "website");
                foreach (var node in doc.QuerySelectorAll("meta[property^='og:image'],meta[property='article:section'],.duration")) node.Remove();
            }
            foreach (var block in page.Blocks.Where(b => b.Visible))
            {
                if (block == original)
                {
                    if (block.Title.Length > 0) Add(parent, "h2", text: block.Title);
                    foreach (var part in body)
                    {
                        Colors(part, block);
                        parent.AppendChild(part);
                    }
                    Extras(parent, block);
                    if (Links(block.Links).Any()) Actions(Add(parent, "div", "cms-actions"), block.Links);
                }
                else if (block.Kind != "original")
                    BlockContent(Add(parent, "section", "cms-block"), block);
            }
            if (parent.QuerySelector("iframe.cms-studio") is { } studio) studio.Id = "studio";
            else doc.QuerySelector(".play-link")?.Remove();
        }

        private void ArticleMetadata(Page page)
        {
            var type = doc.QuerySelector("meta[property='og:type']") ?? Add(doc.Head!, "meta");
            type.SetAttribute("property", "og:type");
            type.SetAttribute("content", "article");
            foreach (var meta in doc.QuerySelectorAll("meta[property^='og:image']")) meta.Remove();
            if (Media(page.Cover))
            {
                foreach (var (key, value) in new[] { ("og:image", page.Cover), ("og:image:alt", page.Alt) })
                {
                    var meta = Add(doc.Head!, "meta");
                    meta.SetAttribute("property", key);
                    meta.SetAttribute("content", value);
                }
            }
            var data = doc.QuerySelector("script[type='application/ld+json']") ?? Add(doc.Head!, "script");
            data.SetAttribute("type", "application/ld+json");
            data.TextContent = JsonSerializer.Serialize(new Dictionary<string, object?>
            {
                ["@context"] = "https://schema.org", ["@type"] = "Article", ["headline"] = page.Title,
                ["description"] = page.Summary, ["inLanguage"] = "fa", ["image"] = Media(page.Cover) ? page.Cover : null,
                ["articleSection"] = doc.QuerySelector("meta[property='article:section']")?.GetAttribute("content"),
                ["publisher"] = new Dictionary<string, string> { ["@type"] = "Organization", ["name"] = Name },
                ["timeRequired"] = $"PT{Math.Max(1, page.Minutes)}M"
            });
        }

        private void UpdateCopy(Block block)
        {
            var nodes = CopyNodes(doc);
            var lines = block.Text.ReplaceLineEndings("\n").Split('\n');
            // Unchanged lines keep the original inline direction, emphasis and manual line breaks.
            if (lines.Length == nodes.Length)
            {
                for (var i = 0; i < nodes.Length; i++)
                    if (CopyLine(nodes[i]) != lines[i]) nodes[i].TextContent = lines[i];
                foreach (var a in doc.QuerySelectorAll(".toc a"))
                    a.TextContent = doc.GetElementById(a.GetAttribute("href")![1..])!.TextContent;
            }
            else if (doc.QuerySelector(".reader") is { } reader)
            {
                Get(".answer").Remove();
                reader.ClassName = "reader cms-simple";
                reader.TextContent = "";
                Add(reader, "p", "cms-text", block.Text);
            }
            else
            {
                var story = Get(".story");
                story.TextContent = "";
                Add(story, "p", "cms-text", block.Text);
                foreach (var node in doc.QuerySelectorAll(".guidance h2, .guidance p, .guidance details")) node.Remove();
            }
        }

        private void RewriteLinks(Page current)
        {
            var root = new Uri("https://edition.invalid/" + Originals[current.Id] + "/");
            foreach (var a in doc.QuerySelectorAll("a[href]"))
            {
                var href = a.GetAttribute("href")!;
                if (!href.Contains("index.html", StringComparison.Ordinal)) continue;
                var url = new Uri(root, href);
                var slug = url.AbsolutePath[..^"index.html".Length].Trim('/');
                if (slug is "" or "magazine")
                {
                    var target = Target(slug == "magazine" ? "/magazine/" : url.Fragment.Length > 0 ? url.Fragment : "/");
                    if (target == null) { a.Remove(); continue; }
                    a.SetAttribute("href", target);
                    a.TextContent = a.TextContent.Replace("پژواک", Brand.Name);
                    continue;
                }
                var id = Originals.Single(pair => pair.Value == slug).Key;
                if (!pages.TryGetValue(id, out var page) || (url.Fragment == "#consult" &&
                    !page.Blocks.Any(b => b.Visible && b.Kind == "original")))
                {
                    if (a.ParentElement!.LocalName == "li") a.ParentElement.Remove();
                    else a.Remove();
                    continue;
                }
                a.SetAttribute("href", prefix + page.Url + url.Fragment);
                if (a.QuerySelector("time") is { } time)
                {
                    a.QuerySelector("span")!.TextContent = page.Title;
                    Duration(time, page);
                }
                else if (url.Fragment.Length == 0) a.TextContent = (id is "piano" or "guitar" ? "آموزش ساز " : "") + page.Title;
            }
            foreach (var node in doc.QuerySelectorAll(".reading, .next, .copy aside"))
                if (node.QuerySelector("a") == null) node.Remove();
            if (doc.QuerySelector(".reading") is { } reading)
            {
                reading.QuerySelector("h2")!.TextContent = current.Title + " در " + Magazine;
                reading.QuerySelector("nav")!.SetAttribute("aria-label", "مقاله‌های " + current.Title);
                var preferred = current.Id == "piano" ? "piano-coordination" : "guitar-types";
                var card = pages.GetValueOrDefault(preferred) ?? pages.Values.First(p => prefix + p.Url == reading.QuerySelector("a")!.GetAttribute("href"));
                Image(reading.QuerySelector("img")!, card.Cover, card.Alt);
            }
        }
    }
}
