using AngleSharp.Dom;

namespace Pejvak.Business;

public sealed partial class SiteRenderer
{
    private sealed partial class View
    {
        public void Home()
        {
            Metadata(Name + " | " + Brand.Slogan, Brand.Title + " " + Brand.Slogan);
            if (Color(Brand.Background)) Get("meta[name=theme-color]").SetAttribute("content", Brand.Background);
            Get("#lookup label").TextContent = "جست‌وجو در " + Brand.Name;
            foreach (var menu in doc.QuerySelectorAll("#navigation nav, #links"))
            {
                menu.TextContent = "";
                Actions(menu, site.Menu);
            }
            Hero();
            var phone = Get(PrimaryPhone);
            if (SiteRules.DialNumber(Brand.FooterPhone) is { } dial)
            {
                if (dial != SiteRules.DialNumber(phone.TextContent))
                    phone.SetAttribute("href", "tel:" + dial);
                phone.TextContent = PersianDigits(SiteRules.AsciiPhone(Brand.FooterPhone).Trim());
            }
            var main = Get("main");
            var skip = Get(".skip");
            if (sections.FirstOrDefault() is { } first)
            {
                skip.SetAttribute("href", "#" + Anchor(first.Id));
                skip.TextContent = "رفتن به " + first.Title;
            }
            else skip.Remove();

            var guides = Get(".guides");
            var eventInfo = Get("#orff");
            var controls = Get(".story-controls");
            var ages = Get(".children fieldset");
            var familyDesigns = doc.QuerySelectorAll(".courses details[data-family]")
                .ToDictionary(node => node.GetAttribute("data-family")!, node => node);
            foreach (var node in doc.QuerySelectorAll("main > section.pad")) node.Remove();
            var kinds = new HashSet<string>();
            foreach (var section in sections)
            {
                var node = Add(main, "section", "pad");
                node.Id = Anchor(section.Id);
                var kind = section.Kind;
                if (kind is not ("courses" or "start" or "children" or "teachers" or "journal" or "events" or "about") || !kinds.Add(kind))
                {
                    node.ClassList.Add("cms-section");
                    BlockContent(node, section);
                    continue;
                }
                node.ClassList.Add(kind);
                Colors(node, section);
                var intro = kind == "events" ? node : Add(node, "div");
                Add(intro, "h2", text: section.Title);
                if (section.Text.Length > 0) Add(intro, "p", "cms-text", section.Text);
                switch (kind)
                {
                    case "courses":
                        Courses(intro, section, familyDesigns);
                        break;
                    case "journal":
                        intro.ClassName = "journal-head";
                        Actions(intro, section.Links);
                        var stories = Add(node, "ul", "story-grid");
                        stories.Id = "latest";
                        stories.SetAttribute("tabindex", "0");
                        stories.SetAttribute("aria-label", section.Title);
                        Cards(stories, section.Items.Count == 0 ? Articles.Take(5) : Selected(section));
                        if (stories.ChildElementCount > 1) node.AppendChild(controls);
                        if (stories.ChildElementCount == 0) stories.Remove();
                        node.AppendChild(guides);
                        break;
                    case "children":
                        intro.AppendChild(ages);
                        var tip = Add(intro, "p");
                        tip.Id = "age-tip";
                        tip.SetAttribute("role", "status");
                        var groups = Add(intro, "div", "cms-groups");
                        foreach (var group in Selected(section))
                        {
                            var a = Add(groups, "a", text: group.Title);
                            a.SetAttribute("href", prefix + group.Url);
                            if (group.Id is "under-seven" or "seven-plus") a.SetAttribute("data-group", group.Id);
                        }
                        Actions(Add(intro, "div", "links"), section.Links);
                        break;
                    case "events":
                        var events = Add(node, "div");
                        events.AppendChild(eventInfo);
                        Actions(Add(events, "div", "links"), section.Links);
                        break;
                    case "about":
                    case "teachers":
                        Actions(intro, section.Links.Take(1));
                        if (kind == "teachers") Paths(node, section.Links.Skip(1), true);
                        else Actions(Add(node, "div", "links"), section.Links.Skip(1));
                        break;
                    case "start":
                        Paths(node, section.Links);
                        break;
                }
                Extras(node, section, kind is not ("journal" or "courses" or "children"));
            }
            foreach (var a in doc.QuerySelectorAll(".guides a, .events details a"))
            {
                if (Target(a.GetAttribute("href")!) is { } href) a.SetAttribute("href", href);
                else a.Remove();
            }
        }

        private void Hero()
        {
            Get("head script:not([src])").Remove();
            Get("#title span").TextContent = Brand.Title;
            Get("#title span + span").TextContent = Brand.Slogan;
            var field = Get(".playfield");
            if (Brand.Height != HeroHeight(doc))
                field.SetAttribute("style", $"height:{Math.Clamp(Brand.Height, 30, 100)}svh;min-height:0");
            if (Brand.Hero == "musical")
            {
                Get("#surface").SetAttribute("aria-label", "ساز تعاملی " + Brand.Name);
                // config.js initializes the trusted audio settings; discard its static copy before hero.js mounts.
                doc.Head!.InsertBefore(Get("script[src='/cms/public.js']"), Get("script[src='/hero.js']"));
            }
            else
            {
                foreach (var node in doc.QuerySelectorAll("#surface, #motion, #sound, #keys, .hint, script[src]:not([src='/cms/public.js'])")) node.Remove();
                if (Brand.Hero is "piano" or "guitar")
                {
                    field.ClassList.Add("cms-play");
                    Tool(field, Brand.Hero);
                }
                else if (Brand.Hero == "image") Artwork(field, Brand.Image, Brand.Title);
            }

            var nav = Get(".paths05");
            var buttons = Links(site.Buttons).ToList();
            var slots = nav.Children.ToArray();
            for (var i = 0; i < Math.Max(slots.Length, buttons.Count); i++)
            {
                if (i >= buttons.Count)
                {
                    // The musical score always expects an SVG track, even with no visible buttons.
                    if (i == 0 && Brand.Hero == "musical")
                    {
                        var track = Add(Get("#home"), "div");
                        track.Id = "learn";
                        track.SetAttribute("hidden", "");
                        track.AppendChild(slots[i].QuerySelector("svg")!);
                    }
                    slots[i].Remove();
                    continue;
                }
                var (link, href) = buttons[i];
                var a = i < slots.Length ? slots[i] : Add(nav, "a");
                a.SetAttribute("href", href);
                a.ClassName = Style(link);
                (a.QuerySelector("span") ?? Add(a, "span")).TextContent = link.Label;
            }
        }

        private void Courses(IElement intro, Section section, IReadOnlyDictionary<string, IElement> designs)
        {
            intro.Id = "course-list";
            var modes = section.Links.Take(2).Where(l => l.Target.StartsWith("https://www.pezhvakacademy.com/Fa/Edu/", StringComparison.Ordinal)).ToList();
            if (modes.Count != 2) modes.Clear();
            var nav = Add(intro, "nav", "modes");
            nav.SetAttribute("aria-label", "شیوهٔ آموزش");
            Actions(nav, modes);
            var lessons = (section.Lessons.Count == 0 ? pages.Values.Where(p => p.Kind == "lesson").Take(3)
                : section.Lessons.Where(pages.ContainsKey).Select(id => pages[id])).ToArray();
            if (lessons.Length > 0)
            {
                if (nav.ChildElementCount == 0) Add(nav, "a", text: "سازها").SetAttribute("href", "#class-list");
                Add(nav, "a", text: "آموزش‌های رایگان").SetAttribute("href", "#free-lessons");
            }
            var container = intro;
            intro = Add(container, "div");
            intro.Id = "class-list";
            if (section.Families is { } families) InstrumentFamilies(intro, families, designs);
            else InstrumentCards(intro, section);
            var rest = section.Links.Skip(modes.Count).ToList();
            if (section.Families == null && section.Items.Contains("setar") && pages.ContainsKey("setar"))
                rest.RemoveAll(l => l.Target == "https://www.pezhvakacademy.com/Fa/ClassDetails/7/سه-تار/");
            var catalog = rest.LastOrDefault();
            if (modes.Count == 2 && catalog?.Target == modes[0].Target)
            {
                Paths(intro, rest.SkipLast(1)).ClassList.Add("instruments");
                if (catalog.Visible)
                {
                    var a = Add(intro, "a", "textlink " + Style(catalog), catalog.Label);
                    a.Id = "catalog";
                    a.SetAttribute("href", catalog.Target);
                    Arrow(a);
                }
            }
            else Paths(intro, rest).ClassList.Add("instruments");
            if (lessons.Length > 0)
            {
                var free = Add(container, "div");
                free.Id = "free-lessons";
                Cards(Add(free, "ul", "story-grid"), lessons);
            }
        }

        private void InstrumentCards(IElement intro, Section section)
        {
            var worlds = Add(intro, "div", "worlds instruments");
            foreach (var p in Selected(section))
            {
                var a = Add(worlds, "a");
                a.SetAttribute("href", prefix + p.Url);
                if (Media(p.Cover))
                {
                    var image = Add(a, "img");
                    Image(image, p.Cover, p.Alt);
                    image.SetAttribute("loading", "lazy");
                    image.SetAttribute("width", "1200");
                    image.SetAttribute("height", "800");
                }
                Add(a, "strong", text: p.Title);
                Arrow(Add(a, "span", text: p.Kind == "instrument" ? "بشنو و بنواز" : "بیشتر بخوان"));
            }
            if (worlds.ChildElementCount == 0) worlds.Remove();
        }

        private IElement Paths(IElement parent, IEnumerable<Link> links, bool teachers = false)
        {
            var paths = Add(parent, "div", "paths");
            foreach (var (link, href) in Links(links))
            {
                var pieces = link.Label.Split(" | ", teachers ? 2 : 1);
                var a = Add(paths, "a", Style(link), pieces[0]);
                a.SetAttribute("href", href);
                if (pieces.Length > 1) Add(a, "small", text: pieces[1]);
                Arrow(a);
            }
            return paths;
        }

        private void Arrow(IElement a) => a.AppendChild(Get("#featured svg:last-child").Clone(true));
    }
}
