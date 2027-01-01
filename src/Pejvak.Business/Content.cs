namespace Pejvak.Business;

// A revision is a consistent snapshot of the whole website. References use IDs, never list positions.
public sealed class Site
{
    public Brand Brand { get; set; } = new();
    public List<Link> Menu { get; set; } = [];
    public List<Link> Buttons { get; set; } = [];
    public List<Section> Sections { get; set; } = [];
    public List<Page> Pages { get; set; } = [];
}

public sealed class Brand
{
    public string Name { get; set; } = "پژواک";
    public string Subtitle { get; set; } = "آموزشگاه موسیقی";
    public string Title { get; set; } = "پژواک";
    public string Slogan { get; set; } = "موسیقیِ درون تو";
    public string Logo { get; set; } = "/assets/03-violet.svg";
    public string Font { get; set; } = "Pejvak Siah";
    public string Background { get; set; } = "#0C1B1B";
    public string Color { get; set; } = "#FAF1DB";
    public string Accent { get; set; } = "#9DE4D1";
    public string Hero { get; set; } = "musical";
    public int Height { get; set; } = 78;
    public string Image { get; set; } = "";
    public string FooterPhone { get; set; } = "";
}

public sealed class Link
{
    public string Label { get; set; } = "";
    public string Target { get; set; } = "";
    public string Style { get; set; } = "plain";
    public bool Visible { get; set; } = true;
}

public class Block
{
    public string Kind { get; set; } = "text";
    public string Title { get; set; } = "";
    public string Text { get; set; } = "";
    public string Media { get; set; } = "";
    public string Tool { get; set; } = "";
    public string Background { get; set; } = "";
    public string Color { get; set; } = "";
    public List<Link> Links { get; set; } = [];
    public List<string> Items { get; set; } = [];
    public bool Visible { get; set; } = true;
}

public sealed class Section : Block
{
    public string Id { get; set; } = "";
    public List<string> Lessons { get; set; } = [];
    public List<InstrumentFamily>? Families { get; set; }
}

public sealed class InstrumentFamily
{
    public string Title { get; set; } = "";
    public string Theme { get; set; } = "";
    public string Ink { get; set; } = "";
    public string Wash { get; set; } = "";
    public bool Visible { get; set; } = true;
    public List<InstrumentCourse> Courses { get; set; } = [];
}

public sealed class InstrumentCourse
{
    public string Title { get; set; } = "";
    public string Target { get; set; } = "";
    public string Image { get; set; } = "";
    public string Practice { get; set; } = "";
    public bool Visible { get; set; } = true;
}

public sealed class Lesson
{
    public string Instrument { get; set; } = "";
    public string Course { get; set; } = "";
    public string Mode { get; set; } = "solo";
    public string Hint { get; set; } = "";
    public int Bpm { get; set; } = 72;
    public List<string> Sequence { get; set; } = [];
    public List<LessonStep> Steps { get; set; } = [];
}

public sealed class LessonStep
{
    public string Title { get; set; } = "";
    public string Text { get; set; } = "";
    public string Video { get; set; } = "";
}

public sealed class Page
{
    public string Id { get; set; } = "";
    public string Kind { get; set; } = "page";
    public string Slug { get; set; } = "";
    public string Title { get; set; } = "";
    public string Summary { get; set; } = "";
    public string Cover { get; set; } = "";
    public string Alt { get; set; } = "";
    public int Minutes { get; set; } = 3;
    public bool Visible { get; set; } = true;
    public List<Block> Blocks { get; set; } = [];
    public Lesson? Lesson { get; set; }
    [System.Text.Json.Serialization.JsonIgnore]
    public string Url => "/" + Slug + "/";
}
