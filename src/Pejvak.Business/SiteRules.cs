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
    internal static bool FamilyTheme(string theme) => theme is "" or "pluck" or "keys" or "bow" or "beat" or "air";

    internal static string AsciiPhone(string value) => string.Concat(value.Select(c => c switch
    {
        >= '۰' and <= '۹' => (char)('0' + c - '۰'),
        >= '٠' and <= '٩' => (char)('0' + c - '٠'),
        _ => c
    }));

    internal static string? DialNumber(string value)
    {
        if (value.Length > 40) return null;
        var number = AsciiPhone(value).Trim();
        if (!Regex.IsMatch(number, @"\A\+?[0-9() -]+\z")) return null;
        var dial = Regex.Replace(number, @"[() -]", "");
        return Regex.IsMatch(dial, @"\A\+?[0-9]{7,15}\z") ? dial : null;
    }
    static bool Target(string target, HashSet<string> pages, HashSet<string> sections)
    {
        if (target is "/" or "/magazine/" or "#contact" or "#home" or "#guide" or "#adults" or "#orff") return true;
        if (target.StartsWith('#')) return sections.Contains(target[1..]);
        if (target.StartsWith("page:", StringComparison.Ordinal)) return pages.Contains(target[5..]);
        if (Regex.IsMatch(target, @"\Atel:\+?[0-9() -]+\z")) return true;
        return target.StartsWith("https://", StringComparison.OrdinalIgnoreCase) && !target.Any(char.IsControl)
            && Uri.TryCreate(target, UriKind.Absolute, out var uri) && uri.Host.Length > 0 && uri.UserInfo.Length == 0;
    }

    public static void Validate(Site site, List<MediaChoice> assets, HashSet<string> videos, bool publish)
    {
        var media = assets.ToDictionary(x => x.Url, x => x.Type);
        bool Picture(string url) => url == "" || media.TryGetValue(url, out var type) && type.StartsWith("image/");
        var b = site.Brand;
        Check(b.Font is "Pejvak Siah" or "Vazirmatn" or "Shabnam", "قلم انتخاب‌شده پشتیبانی نمی‌شود.");
        Check(b.Hero is "musical" or "image" or "plain" or "piano" or "guitar" && b.Height is >= 30 and <= 100,
            "نوع یا ارتفاع بخش آغازین معتبر نیست.");
        Check(!string.IsNullOrWhiteSpace(b.Name) && new[] { b.Title, b.Slogan, b.Name, b.Subtitle }.All(s => s.Length <= 250), "متن نشان یا شعار معتبر نیست.");
        Check(Color(b.Background) && Color(b.Accent) && Color(b.Color), "رنگ‌های بخش آغازین را بررسی کنید.");
        Check(b.FooterPhone == "" || DialNumber(b.FooterPhone) != null, "شمارهٔ تماس اصلی باید ۷ تا ۱۵ رقم داشته باشد.");
        Check(Picture(b.Image) && Picture(b.Logo) && (!publish || b.Hero != "image" || b.Image != ""), "تصویر نشان یا بخش آغازین را بررسی کنید.");
        // JSON nullability checks do not cover collection elements.
        Check(!site.Pages.Contains(null!) && !site.Sections.Contains(null!), "صفحه یا بخش خالی است.");
        var pages = site.Pages.Select(p => p.Id).ToHashSet();
        var sections = site.Sections.Select(s => s.Id).ToHashSet();
        Check(pages.Count == site.Pages.Count && sections.Count == site.Sections.Count && pages.All(Id) && sections.All(Id), "شناسهٔ صفحه یا بخش تکراری یا نامعتبر است.");
        Check(site.Pages.Count <= 1000 && site.Sections.Count <= 100, "تعداد صفحه‌ها یا بخش‌ها بیش از حد مجاز است.");
        var byId = site.Pages.ToDictionary(p => p.Id);
        foreach (var section in site.Sections)
        {
            Check(section.Lessons.Distinct().Count() == section.Lessons.Count && section.Lessons.All(id => id != null && byId.GetValueOrDefault(id)?.Kind == "lesson"),
                "فهرست آموزش‌های رایگان شامل درس نامعتبر یا تکراری است.");
            if (section.Families is not { } families) continue;
            Check(families.Count <= 30, "هر بخش حداکثر ۳۰ خانوادهٔ ساز دارد.");
            foreach (var family in families)
            {
                if (family == null) throw new ArgumentException("مشخصات خانوادهٔ ساز را کامل کنید.");
                Check(!string.IsNullOrWhiteSpace(family.Title) && family.Title.Length <= 150 && FamilyTheme(family.Theme)
                    && (family.Ink == "" || Color(family.Ink)) && (family.Wash == "" || Color(family.Wash)) && family.Courses.Count <= 60,
                    "نام، طرح یا رنگ خانوادهٔ ساز را بررسی کنید.");
                foreach (var course in family.Courses)
                    Check(course != null && !string.IsNullOrWhiteSpace(course.Title) && course.Title.Length <= 150
                        && course.Target.Length <= 2048 && Target(course.Target, pages, sections) && Picture(course.Image)
                        && (course.Practice == "" || byId.GetValueOrDefault(course.Practice)?.Kind == "instrument"),
                        $"نام، پیوند یا تصویر سازهای «{family.Title}» را بررسی کنید.");
            }
        }
        var paths = new HashSet<string>();
        foreach (var p in site.Pages)
        {
            Check(p.Kind is "instrument" or "children" or "course" or "page" or "event" or "article" or "lesson", "نوع صفحه معتبر نیست.");
            if (p.Kind == "lesson") ValidateLesson(p, byId, videos, publish && p.Visible);
            Check(p.Slug.Length is > 0 and <= 160 && p.Slug != "magazine" && paths.Add(p.Slug) &&
                p.Slug.Split('/').All(Id) && p.Slug.Split('/')[0] is not ("assets" or "media" or "admin" or "tools" or "preview" or "cms" or "health"),
                $"نشانی «{p.Title}» تکراری، رزروشده یا نامعتبر است.");
            Check(p.Title.Length <= 250 && !string.IsNullOrWhiteSpace(p.Title) && p.Summary.Length <= 3000 && p.Alt.Length <= 512 && Picture(p.Cover)
                && p.Minutes is >= 1 and <= 1440 && p.Blocks.Count <= 200, $"مشخصات صفحهٔ «{p.Title}» را بررسی کنید.");
            if (publish && p.Visible && p.Kind is "article" or "lesson")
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
            Check(block.Tool is "" or "piano" or "guitar" or "setar" && (block.Media == "" || media.ContainsKey(block.Media)), "ابزار یا رسانه را بررسی کنید.");
            Check(block.Items.All(pages.Contains) && block.Items.Distinct().Count() == block.Items.Count, "فهرست شامل صفحهٔ حذف‌شده یا تکراری است.");
        }
        foreach (var link in site.Menu.Concat(site.Buttons).Concat(blocks.SelectMany(b => b.Links)))
        {
            Check(link is not null && link.Label.Length is > 0 and <= 150 && link.Style is "primary" or "outline" or "plain" && link.Target.Length <= 2048
                && Target(link.Target, pages, sections), $"عنوان یا مقصد پیوند «{link?.Label}» را بررسی کنید.");
        }
    }

    private static void ValidateLesson(Page page, Dictionary<string, Page> pages, HashSet<string> videos, bool publishing)
    {
        var lesson = page.Lesson ?? throw new ArgumentException("مشخصات درس را کامل کنید.");
        var instrument = pages.GetValueOrDefault(lesson.Instrument);
        Check(lesson.Instrument == "" && !publishing || instrument?.Kind == "instrument" && (!publishing || instrument.Visible),
            $"ساز مرتبط با «{page.Title}» را انتخاب و پیش از انتشار نمایان کنید.");
        if (lesson.Course != "")
        {
            var course = pages.GetValueOrDefault(lesson.Course);
            Check(course != page && (course?.Kind == "course" || course is { Kind: "lesson", Lesson.Mode: "video" } && course.Lesson.Instrument == lesson.Instrument),
                "دورهٔ مرتبط باید یک دوره یا آموزش ویدیویی همین ساز باشد.");
        }
        Check(lesson.Mode is "solo" or "chord" or "video" && lesson.Bpm is >= 40 and <= 160 && lesson.Sequence.Count <= 64 && lesson.Steps.Count <= 60
            && (lesson.Mode != "video" || lesson.Sequence.Count == 0) && lesson.Hint.Length <= 512,
            "نوع درس، سرعت، تعداد ضرب‌ها یا تعداد گام‌ها معتبر نیست.");
        if (lesson.Mode == "chord")
            Check(lesson.Instrument is "" or "guitar" or "piano", "برای تمرین آکورد، گیتار یا پیانو را انتخاب کنید.");
        Check(lesson.Sequence.All(t => t == "-" || (lesson.Mode == "chord" ? t is "C" or "Dm" or "Em" or "F" or "G" or "Am"
            : t is "C4" or "D4" or "Dk4" or "E4" or "Ek4" or "F4" or "G4" or "A4" or "B4" or "C5")), "نت یا آکورد نامعتبر است.");
        if (publishing) Check(lesson.Mode == "video" ? lesson.Steps.Count > 0 : lesson.Sequence.Any(t => t != "-"),
            $"«{page.Title}» به تمرین یا گام ویدیویی نیاز دارد.");
        foreach (var step in lesson.Steps)
            Check(step != null && step.Title.Length <= 250 && step.Text.Length <= 5000 && (step.Video == "" && !publishing || videos.Contains(step.Video))
                && (!publishing || !string.IsNullOrWhiteSpace(step.Title)), $"عنوان و ویدیوی گام‌های «{page.Title}» را بررسی کنید.");
    }
}
