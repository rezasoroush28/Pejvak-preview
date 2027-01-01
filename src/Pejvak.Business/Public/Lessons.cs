using AngleSharp.Dom;

namespace Pejvak.Business;

public sealed partial class SiteRenderer
{
    private sealed partial class View
    {
        public void PracticeAssets()
        {
            if (doc.QuerySelector(".pv-practice") == null) return;
            Stylesheet("/cms/practice.css");
            var script = Add(doc.Head!, "script");
            script.SetAttribute("src", "/cms/practice.js");
            script.SetAttribute("defer", "");
        }

        private string LessonLabel(Lesson lesson)
        {
            var mode = lesson.Mode switch { "chord" => "تمرین آکورد", "solo" => "تمرین تک‌نت", _ => "دورهٔ ویدیویی" };
            return pages.TryGetValue(lesson.Instrument, out var p) ? p.Title + "  /  " + mode : mode;
        }

        private IElement Practice(IElement parent, Lesson lesson, string title, string hint)
        {
            var studio = Add(parent, "section", "pv-practice");
            studio.SetAttribute("data-instrument", lesson.Instrument);
            studio.SetAttribute("data-mode", lesson.Mode);
            studio.SetAttribute("data-bpm", lesson.Bpm.ToString());
            Add(studio, "h2", text: title);
            Add(studio, "p", text: hint);
            var trail = Add(studio, "ol");
            trail.SetAttribute("dir", "ltr");
            foreach (var token in lesson.Sequence) Add(trail, "li", text: token);
            return studio;
        }

        private void LessonBody(IElement parent, IElement lead, Page page, Lesson lesson)
        {
            if (pages.TryGetValue(lesson.Instrument, out var instrument))
                Add(lead, "a", "study-link", $"می‌خوای {instrument.Title} یاد بگیری؟").SetAttribute("href", prefix + instrument.Url);
            if (pages.TryGetValue(lesson.Course, out var course))
                Add(lead, "a", "study-link", "دیدن دوره: " + course.Title).SetAttribute("href", prefix + course.Url);
            if (lesson.Mode != "video" && lesson.Sequence.Count > 0)
            {
                Practice(parent, lesson, lesson.Mode == "chord" ? "همراهی را تمرین کن" : "ردِ صدا را بگیر",
                    string.IsNullOrWhiteSpace(lesson.Hint) ? "اول گوش بده، بعد مسیر را با سرعت دلخواهت تکرار کن." : lesson.Hint);
            }
            if (lesson.Steps.Count == 0) return;
            var series = Add(parent, "section", "study-series");
            Add(series, "h2", text: "گام‌های آموزش");
            foreach (var step in lesson.Steps)
            {
                var part = Add(series, "details");
                part.SetAttribute("name", "lesson-steps");
                if (part == series.Children[1]) part.SetAttribute("open", "");
                Add(part, "summary", text: step.Title);
                if (step.Text.Length > 0) Add(part, "p", "cms-text", step.Text);
                if (step.Video == "") continue;
                var player = Add(part, "video");
                player.SetAttribute("src", videoSource(page.Id, step.Video));
                player.SetAttribute("aria-label", step.Title);
                player.SetAttribute("controls", "");
                player.SetAttribute("playsinline", "");
                player.SetAttribute("preload", "none");
                player.SetAttribute("controlslist", "nodownload");
                if (Media(page.Cover)) player.SetAttribute("poster", page.Cover);
            }
        }
    }
}
