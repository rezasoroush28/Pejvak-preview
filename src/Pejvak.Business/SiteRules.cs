using System.Text.RegularExpressions;

namespace Pejvak.Business;

public static class SiteRules
{
    static void Check(bool valid, string error)
    {
        if (!valid) throw new ArgumentException(error);
    }

    static bool Id(string id) => id.Length is > 0 and <= 80 && Regex.IsMatch(id, @"\A[a-z0-9][a-z0-9-]*\z");
    static bool Color(string color) => Regex.IsMatch(color, @"\A#[0-9a-fA-F]{6}\z");
    static bool Target(string target, HashSet<string> pages, HashSet<string> sections)
    {
        if (target is "/" or "/magazine/" or "#contact" or "#home" or "#guide" or "#adults" or "#orff") return true;
        if (target.StartsWith('#')) return sections.Contains(target[1..]);
        if (target.StartsWith("page:", StringComparison.Ordinal)) return pages.Contains(target[5..]);
        if (Regex.IsMatch(target, @"\Atel:\+?[0-9() -]+\z")) return true;
        return target.StartsWith("https://", StringComparison.OrdinalIgnoreCase) && !target.Any(char.IsControl)
            && Uri.TryCreate(target, UriKind.Absolute, out var uri) && uri.Host.Length > 0 && uri.UserInfo.Length == 0;
    }

    public static void Validate(Site site, List<MediaChoice> assets, bool publish)
    {
        var media = assets.ToDictionary(x => x.Url, x => x.Type);
        bool Picture(string url) => url == "" || media.TryGetValue(url, out var type) && type.StartsWith("image/");
        var b = site.Brand;
        Check(b.Font is "Pejvak Siah" or "Vazirmatn" or "Shabnam", "قلم انتخاب‌شده پشتیبانی نمی‌شود.");
        Check(b.Hero is "musical" or "image" or "plain" or "piano" or "guitar" && b.Height is >= 30 and <= 100,
            "نوع یا ارتفاع بخش آغازین معتبر نیست.");
        Check(!string.IsNullOrWhiteSpace(b.Name) && new[] { b.Title, b.Slogan, b.Name, b.Subtitle }.All(s => s.Length <= 250), "متن نشان یا شعار معتبر نیست.");
        Check(Color(b.Background) && Color(b.Accent) && Color(b.Color), "رنگ‌های بخش آغازین را بررسی کنید.");
        Check(Picture(b.Image) && Picture(b.Logo) && (!publish || b.Hero != "image" || b.Image != ""), "تصویر نشان یا بخش آغازین را بررسی کنید.");
        // JSON nullability checks do not cover collection elements.
        Check(!site.Pages.Contains(null!) && !site.Sections.Contains(null!), "صفحه یا بخش خالی است.");
        var pages = site.Pages.Select(p => p.Id).ToHashSet();
        var sections = site.Sections.Select(s => s.Id).ToHashSet();
        Check(pages.Count == site.Pages.Count && sections.Count == site.Sections.Count && pages.All(Id) && sections.All(Id), "شناسهٔ صفحه یا بخش تکراری یا نامعتبر است.");
        Check(site.Pages.Count <= 1000 && site.Sections.Count <= 100, "تعداد صفحه‌ها یا بخش‌ها بیش از حد مجاز است.");
        var paths = new HashSet<string>();
        foreach (var p in site.Pages)
        {
            Check(p.Kind is "instrument" or "children" or "course" or "page" or "event" or "article", "نوع صفحه معتبر نیست.");
            Check(p.Slug.Length is > 0 and <= 160 && p.Slug != "magazine" && paths.Add(p.Slug) &&
                p.Slug.Split('/').All(Id) && p.Slug.Split('/')[0] is not ("assets" or "media" or "admin" or "tools" or "preview" or "cms" or "health"),
                $"نشانی «{p.Title}» تکراری، رزروشده یا نامعتبر است.");
            Check(p.Title.Length <= 250 && !string.IsNullOrWhiteSpace(p.Title) && p.Summary.Length <= 3000 && p.Alt.Length <= 512 && Picture(p.Cover)
                && p.Minutes is >= 1 and <= 1440 && p.Blocks.Count <= 200, $"مشخصات صفحهٔ «{p.Title}» را بررسی کنید.");
            if (publish && p.Visible && p.Kind == "article")
                Check(p.Cover != "" && !string.IsNullOrWhiteSpace(p.Alt) && !string.IsNullOrWhiteSpace(p.Summary), $"«{p.Title}» به خلاصه، تصویر و متن جایگزین نیاز دارد.");
            Check(!p.Blocks.Contains(null!) && p.Blocks.Count(x => x.Kind == "original") <= 1, "هر صفحه فقط یک بخش اصلی دارد.");
        }
        var blocks = site.Sections.Cast<Block>().Concat(site.Pages.SelectMany(p => p.Blocks)).ToList();
        foreach (var block in blocks)
        {
            Check(block.Kind is "text" or "media" or "tool" or "collection" || (block is Section
                ? block.Kind is "start" or "courses" or "teachers" or "journal" or "events" or "children" or "about"
                : block.Kind == "original"), "نوع بخش معتبر نیست.");
            Check(block.Title.Length <= 250 && block.Text.Length <= 50000 && (block.Color == "" || Color(block.Color))
                && (block.Background == "" || Color(block.Background)), "متن یا رنگ بخش را بررسی کنید.");
            Check(block.Tool is "" or "piano" or "guitar" && (block.Media == "" || media.ContainsKey(block.Media)), "ابزار یا رسانه را بررسی کنید.");
            Check(block.Items.All(pages.Contains) && block.Items.Distinct().Count() == block.Items.Count, "فهرست شامل صفحهٔ حذف‌شده یا تکراری است.");
        }
        foreach (var link in site.Menu.Concat(site.Buttons).Concat(blocks.SelectMany(b => b.Links)))
        {
            Check(link is not null && link.Label.Length is > 0 and <= 150 && link.Style is "primary" or "outline" or "plain" && link.Target.Length <= 2048
                && Target(link.Target, pages, sections), $"عنوان یا مقصد پیوند «{link?.Label}» را بررسی کنید.");
        }
    }
}
