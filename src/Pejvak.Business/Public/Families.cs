using System.Globalization;
using AngleSharp.Dom;

namespace Pejvak.Business;

public sealed partial class SiteRenderer
{
    private static string PersianDigits(string value) =>
        string.Concat(value.Select(c => c is >= '0' and <= '9' ? (char)('۰' + c - '0') : c));

    private sealed partial class View
    {
        private void InstrumentFamilies(IElement container, IEnumerable<InstrumentFamily> families,
            IReadOnlyDictionary<string, IElement> designs)
        {
            var groups = families.Where(f => f.Visible)
                .Select(f => (Family: f, Courses: f.Courses.Where(c => c.Visible)
                    .Select(c => (Course: c, Href: Target(c.Target))).Where(c => c.Href != null).ToArray()))
                .Where(g => g.Courses.Length > 0).ToArray();
            if (groups.Length == 0) return;

            var count = PersianDigits(groups.Sum(g => g.Courses.Length).ToString(CultureInfo.InvariantCulture));
            var familyCount = PersianDigits(groups.Length.ToString(CultureInfo.InvariantCulture));
            var controls = Add(container, "div", "family-tools", $"{count} ساز در {familyCount} خانواده");
            var button = Add(controls, "button", text: "نمایش همهٔ سازها");
            button.Id = "all-families";
            button.SetAttribute("type", "button");
            button.SetAttribute("hidden", "");
            foreach (var (family, courses) in groups)
            {
                var design = designs.GetValueOrDefault(family.Theme);
                var panel = Add(container, "details", "family " + (design == null ? "custom" : family.Theme));
                var ink = Color(family.Ink) ? family.Ink : design == null ? "" : StyleValue(design, "--ink");
                var wash = Color(family.Wash) ? family.Wash : design == null ? "" : StyleValue(design, "--wash");
                var style = (Color(ink) ? $"--ink:{ink};" : "") + (Color(wash) ? $"--wash:{wash};" : "");
                if (style.Length > 0) panel.SetAttribute("style", style);

                var summary = Add(panel, "summary");
                if (design?.QuerySelector("summary .emblem") is { } emblem) summary.AppendChild(emblem.Clone(true));
                var description = Add(summary, "span");
                Add(description, "strong", text: family.Title);
                Add(description, "small", text: string.Join("، ", courses.Select(c => c.Course.Title)));
                if (design?.QuerySelector("summary .panorama") is { } panorama) summary.AppendChild(panorama.Clone(true));
                Add(summary, "i").SetAttribute("aria-hidden", "true");

                var list = Add(panel, "ul");
                foreach (var (course, href) in courses)
                {
                    var row = Add(list, "li");
                    var link = Add(row, "a");
                    link.SetAttribute("href", href!);
                    if (Media(course.Image))
                    {
                        var image = Add(link, "img");
                        Image(image, course.Image, "");
                        image.SetAttribute("loading", "lazy");
                        image.SetAttribute("width", "140");
                        image.SetAttribute("height", "70");
                    }
                    Add(link, "strong", text: course.Title);
                    Add(link, "span", "course-action", "مشاهدهٔ دوره");
                    Arrow(link);
                    if (pages.TryGetValue(course.Practice, out var practice) && practice.Kind == "instrument")
                    {
                        var play = Add(row, "a", "play-link", "بشنو و بنواز");
                        play.SetAttribute("href", prefix + practice.Url);
                        Add(play, "span", text: " " + course.Title);
                    }
                }
            }
        }
    }
}
