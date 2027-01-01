using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;
using Pejvak.Storage;

// Package-free runner: dotnet run --project tests/Pejvak.Storage.Tests -c Release
var sandbox = Path.Combine(AppContext.BaseDirectory, Guid.NewGuid().ToString("N"));
string root = "";
var png = Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=");
var cases = new (string Name, Func<IMediaLibrary, Task> Run)[]
{
    ("round trip, edit and volume relocation", RoundTrip),
    ("allowlisted signatures", Signatures),
    ("invalid input and incomplete media", Validation),
    ("exact size limit and non-seekable input", SizeLimit),
    ("cancellation and failed uploads", Interrupted),
    ("parallel commits and metadata snapshots", ConcurrentWrites),
    ("corruption and missing data", Corruption)
};

Directory.CreateDirectory(sandbox);
try
{
    foreach (var test in cases)
    {
        root = Path.Combine(sandbox, test.Name);
        await test.Run(new LocalMediaLibrary(root));
        Console.WriteLine($"PASS: {test.Name}");
    }
}
finally
{
    Directory.Delete(sandbox, recursive: true);
}

async Task RoundTrip(IMediaLibrary library)
{
    Check(library.List().Count == 0 && library.Open(Guid.NewGuid()) is null);
    using var source = new ChunkedInput(png);
    var asset = await library.SaveAsync(source, "  تصویر  ", " متن جایگزین ", " هنر، موسیقی ", "", default);
    Check(source.CanRead && asset.Name == "تصویر" && asset.Alt == "متن جایگزین" && asset.Tags == "هنر، موسیقی");
    Check(asset.Id != Guid.Empty && asset.Url == $"/media/{asset.Id:D}" && !Path.IsPathRooted(asset.StorageKey));
    Check(asset.Size == png.Length && asset.Sha256 == Convert.ToHexStringLower(SHA256.HashData(png)));
    var edit = await library.SaveAsync(null, "new", "", "tag", asset.Url, default);
    Check(edit == (asset with { Name = "new", Alt = "", Tags = "tag" }));
    var moved = Path.Combine(sandbox, "moved");
    Directory.Move(root, moved);
    var restored = new LocalMediaLibrary(moved);
    Check(restored.List().Single() == edit && File.Exists(Path.Combine(moved, edit.StorageKey)));
    var (stream, type) = restored.Open(asset.Id) ?? throw new Exception("Missing asset after move");
    using (stream)
    {
        Check(type == "image/png" && stream.CanSeek && !stream.CanWrite && stream.Position == 0);
        var bytes = new byte[png.Length];
        await stream.ReadExactlyAsync(bytes);
        Check(bytes.SequenceEqual(png));
    }
}

async Task Signatures(IMediaLibrary library)
{
    // Minimal structural fixtures exercise container identification, not codec playback.
    byte[] frame = [0xff, 0xfb, 0x90, 0, .. new byte[413]];
    (string Mime, byte[] Bytes)[] examples =
    [
        ("image/png", png),
        ("image/jpeg", Convert.FromHexString("FFD8FFC0000B080001000101011100FFDA0008010100003F0000FFD9")),
        ("image/webp", Convert.FromBase64String("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA")),
        ("audio/wav", Wave(64)),
        ("audio/mpeg", [.. "ID3"u8, 3, 0, 0, 0, 0, 0, 0, .. frame, .. frame]),
        ("audio/mp4", Movie("soun")),
        ("video/mp4", Movie("vide"))
    ];
    foreach (var (mime, bytes) in examples)
    {
        var asset = await Save(library, bytes);
        Check(asset.Type == mime);
        var opened = library.Open(asset.Id) ?? throw new Exception(mime);
        using (opened.Content) Check(opened.Type == mime);
    }
    Check(library.List().Count == examples.Length);
}

async Task Validation(IMediaLibrary library)
{
    byte[][] invalid =
    [
        [], png[..8], png[..^1], [.. png, .. "<script>"u8], "<svg onload='bad()'/>"u8.ToArray(),
        "<!DOCTYPE html><script>bad()</script>"u8.ToArray(), "MZnot an image"u8.ToArray(),
        [0xff, 0xd8, 0xff, .. "<html>bad"u8, 0xff, 0xd9], "ID3\x03\0\0\0\0\0\0fake"u8.ToArray(),
        Wave(64)[..^1], Movie("text"), Movie("vide")[..^4], Box("ftyp", "isom0000"u8.ToArray()),
        [.. png[..33], 0x7f, 0xff, 0xff, 0xff, .. png[37..]]
    ];
    foreach (var bytes in invalid) await Invalid(() => Save(library, bytes, "photo.png"));
    foreach (var name in new[] { "", " ", "../bad", "x\\bad", "a:b", "x\0y", "a\u202eb", "\ud800", "\u200b",
                 "bad.js", "bad.html", "bad.png.svg", "bad.mp3", new string('a', 161) })
        await Invalid(() => Save(library, png, name));
    foreach (var url in new[] { null, "", "/media/../bad", "https://example.org", $"/media/{Guid.NewGuid():D}" })
        await Invalid(() => library.SaveAsync(null, "file", "", "", url, default));
    await Invalid(() => library.SaveAsync(new MemoryStream(png), "ok", "<script>", "", null, default));
    await Invalid(() => library.SaveAsync(new MemoryStream(png), "ok", "", new string('a', 513), null, default));
    Check(!Directory.EnumerateFileSystemEntries(root).Any());
    var asset = await Save(library, png, "cover.PNG");
    await Invalid(() => library.SaveAsync(null, "bad.js", "", "", asset.Url, default));
    await Invalid(() => library.SaveAsync(new MemoryStream(png), "x", "", "", asset.Url, default));
    await Invalid(() => library.SaveAsync(null, "x", "", "", asset.Url + "?x", default));
    Check(library.List().Single() == asset);
}

async Task SizeLimit(IMediaLibrary library)
{
    const int limit = 32 * 1024 * 1024;
    var bytes = Wave(limit);
    var asset = await Save(library, bytes);
    Check(asset.Size == limit);
    using var stream = new ChunkedInput(new byte[limit + 512], 65536);
    await Invalid(() => library.SaveAsync(stream, "large", "", "", null, default));
    Check(stream.Consumed == limit + 1 && library.List().Single() == asset);
}

async Task Interrupted(IMediaLibrary library)
{
    using var cts = new CancellationTokenSource();
    using var cancelled = new ChunkedInput(png, afterRead: cts.Cancel);
    try
    {
        await library.SaveAsync(cancelled, "image", "", "", null, cts.Token);
        throw new Exception("Expected cancellation");
    }
    catch (OperationCanceledException) when (cts.IsCancellationRequested) { }
    using var broken = new ChunkedInput(png, afterRead: () => throw new IOException("read failed"));
    try
    {
        await library.SaveAsync(broken, "image", "", "", null, default);
        throw new Exception("Expected read failure");
    }
    catch (IOException e) when (e.Message == "read failed") { }
    Check(!Directory.EnumerateFileSystemEntries(root).Any());
}

async Task ConcurrentWrites(IMediaLibrary library)
{
    var other = new LocalMediaLibrary(root);
    var uploads = await Task.WhenAll(Enumerable.Range(0, 12).Select(i => Save(i % 2 == 0 ? library : other, png)));
    Check(uploads.Select(a => a.Id).Distinct().Count() == 12 && library.List().Count == 12);
    var first = uploads[0];
    await Task.WhenAll(Enumerable.Range(0, 24).Select(i => Task.Run(async () =>
    {
        var label = $"edit {i}";
        await (i % 2 == 0 ? library : other).SaveAsync(null, label, label, label, first.Url, default);
        var snapshot = other.List().Single(a => a.Id == first.Id);
        Check(snapshot == (first with { Name = snapshot.Name, Alt = snapshot.Name, Tags = snapshot.Name }));
    })));
    Check(!Directory.EnumerateFiles(root, "*.tmp", SearchOption.AllDirectories).Any());
}

async Task Corruption(IMediaLibrary library)
{
    var asset = await Save(library, png);
    string path = Path.Combine(root, asset.StorageKey);
    File.WriteAllBytes(path, new byte[png.Length]);
    Check(library.Open(asset.Id) is null);
    File.Delete(path);
    Check(library.Open(asset.Id) is null && library.List().Count == 0);
    var next = await Save(library, png);
    var metadata = Path.Combine(root, next.Id.ToString("D"), "asset.json");
    File.WriteAllText(metadata, File.ReadAllText(metadata).Replace("image/png", "text/html"));
    Check(library.Open(next.Id) is null);
    File.WriteAllText(metadata, "{");
    Check(library.Open(next.Id) is null && library.List().Count == 0);
}

static Task<Asset> Save(IMediaLibrary library, byte[] bytes, string name = "media") =>
    library.SaveAsync(new MemoryStream(bytes), name, "", "", null, default);

static async Task Invalid(Func<Task> action)
{
    try { await action(); }
    catch (ArgumentException e) when (e.Message.Any(c => c is >= '\u0600' and <= '\u06ff') && !e.Message.Contains("bad")) { return; }
    throw new Exception("Expected a safe Persian validation error");
}

static void Check(bool condition, [System.Runtime.CompilerServices.CallerArgumentExpression(nameof(condition))] string? expression = null)
{
    if (!condition) throw new Exception(expression);
}

static byte[] Wave(int size)
{
    var bytes = new byte[size];
    Convert.FromHexString("524946460000000057415645666D74201000000001000100401F0000803E0000020010006461746100000000").CopyTo(bytes, 0);
    BinaryPrimitives.WriteInt32LittleEndian(bytes.AsSpan(4), size - 8);
    BinaryPrimitives.WriteInt32LittleEndian(bytes.AsSpan(40), size - 44);
    return bytes;
}

static byte[] Movie(string kind) =>
[
    .. Box("ftyp", "isom0000"u8.ToArray()), .. Box("mdat", [0, 0, 0, 0]),
    .. Box("moov", Box("trak", Box("mdia", Box("hdlr", [.. new byte[8], .. Encoding.ASCII.GetBytes(kind), .. new byte[12]]))))
];

static byte[] Box(string kind, byte[] payload)
{
    byte[] result = [0, 0, 0, 0, .. Encoding.ASCII.GetBytes(kind), .. payload];
    BinaryPrimitives.WriteInt32BigEndian(result, result.Length);
    return result;
}

sealed class ChunkedInput(byte[] bytes, int chunk = 3, Action? afterRead = null) : MemoryStream(bytes)
{
    public override bool CanSeek => false;
    public override long Length => throw new NotSupportedException();
    public int Consumed { get; private set; }

    public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
    {
        var count = await base.ReadAsync(buffer[..Math.Min(chunk, buffer.Length)], cancellationToken);
        Consumed += count;
        afterRead?.Invoke();
        return count;
    }
}
