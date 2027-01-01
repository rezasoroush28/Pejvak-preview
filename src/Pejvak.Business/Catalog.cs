using Pejvak.Storage;

namespace Pejvak.Business;

public record MediaChoice(string Url, string Name, string Alt, string Tags, string Type);

public sealed class Catalog(IMediaLibrary library, string edition)
{
    private readonly MediaChoice[] originals = Directory.EnumerateFiles(Path.Combine(edition, "assets"), "*", SearchOption.AllDirectories)
        .Where(path => Path.GetDirectoryName(path) == Path.Combine(edition, "assets") ||
                       Path.GetDirectoryName(path) == Path.Combine(edition, "assets", "mini"))
        .Where(path => Path.GetExtension(path) is ".jpg" or ".svg")
        .OrderBy(Path.GetFileName)
        .Select(path => new MediaChoice("/" + Path.GetRelativePath(edition, path).Replace('\\', '/'), Path.GetFileNameWithoutExtension(path), "",
            Path.GetFileName(path).Split('-')[0] switch { "piano" => "پیانو، مجله", "guitar" => "گیتار، مجله", _ => "پژواک" },
            path.EndsWith(".svg") ? "image/svg+xml" : "image/jpeg")).ToArray();

    public List<MediaChoice> All() => [.. library.List().Select(a => new MediaChoice(a.Url, a.Name, a.Alt, a.Tags, a.Type)), .. originals];
}
