using System.Buffers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Pejvak.Storage;

/// <summary>Use a private, application-owned volume outside the web root with atomic same-volume renames.</summary>
public sealed class LocalMediaLibrary(string root, string? requiredType = null) : IMediaLibrary
{
    public const int MaxFileBytes = 32 * 1024 * 1024;
    private const string Metadata = "asset.json";
    private const string InvalidUrl = "نشانی رسانه معتبر نیست یا رسانه پیدا نشد.";
    private const string InvalidFile = "فایل رسانه معتبر نیست یا قالب آن پشتیبانی نمی‌شود.";
    private const string InvalidExtension = "پسوند نام رسانه با نوع فایل سازگار نیست.";
    private readonly string _root = Directory.CreateDirectory(Path.GetFullPath(root)).FullName;

    public IReadOnlyList<Asset> List()
    {
        var assets = new List<Asset>();
        foreach (var directory in Directory.EnumerateDirectories(_root))
        {
            var key = Path.GetFileName(directory);
            if (Guid.TryParseExact(key, "D", out var id) && key == id.ToString("D") && ReadAsset(id) is { } asset)
                assets.Add(asset);
        }
        return assets.OrderByDescending(a => a.CreatedUtc).ThenBy(a => a.Id).ToArray();
    }

    public async Task<Asset> SaveAsync(Stream? file, string name, string alt, string tags, string? url, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        if (!ValidText(name, 160) || !ValidText(alt, 512) || !ValidText(tags, 512))
            throw new ArgumentException("نام، متن جایگزین یا برچسب‌های رسانه معتبر نیست یا بیش از حد طولانی است.");
        name = name.Trim();
        alt = alt.Trim();
        tags = tags.Trim();
        if (!ValidName(name))
            throw new ArgumentException("نام رسانه را بدون مسیر و نویسه‌های غیرمجاز وارد کنید.");

        if (file is null)
        {
            if (url is not { Length: 43 } || !url.StartsWith("/media/", StringComparison.Ordinal) ||
                !Guid.TryParseExact(url.AsSpan(7), "D", out var existingId) || ReadAsset(existingId) is not { } original ||
                !url.Equals(original.Url, StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException(InvalidUrl);
            if (!MediaSignatures.MatchesName(original.Type, name))
                throw new ArgumentException(InvalidExtension);

            var edited = original with { Name = name, Alt = alt, Tags = tags };
            var directory = Path.Combine(_root, existingId.ToString("D"));
            var temporary = Path.Combine(directory, $"{Guid.NewGuid():N}.tmp");
            try
            {
                WriteMetadata(temporary, edited, ct);
                await ReplaceMetadataAsync(temporary, Path.Combine(directory, Metadata), ct);
                return edited;
            }
            finally
            {
                File.Delete(temporary);
            }
        }

        if (!string.IsNullOrEmpty(url))
            throw new ArgumentException("برای ویرایش مشخصات رسانه، فایل جدید ارسال نکنید.");
        if (!file.CanRead)
            throw new ArgumentException(InvalidFile);

        // Only complete GUID directories are visible. A crash during staging cannot publish a partial asset.
        var id = Guid.NewGuid();
        var staging = Path.Combine(_root, $".{id:N}.tmp");
        Directory.CreateDirectory(staging);
        try
        {
            Asset asset;
            await using (var output = CreatePrivateFile(Path.Combine(staging, "content.bin"), FileOptions.Asynchronous))
            {
                var checksum = await CopyAndHashAsync(file, output, ct);
                await output.FlushAsync(ct);
                var type = new MediaSignatures(output).Detect() ?? throw new ArgumentException(InvalidFile);
                if (requiredType != null && type != requiredType) throw new ArgumentException(InvalidFile);
                if (!MediaSignatures.MatchesName(type, name))
                    throw new ArgumentException(InvalidExtension);
                asset = new Asset(id, name, alt, tags, type, output.Length, checksum, DateTimeOffset.UtcNow);
                output.Flush(flushToDisk: true);
            }
            WriteMetadata(Path.Combine(staging, Metadata), asset, ct);
            Directory.Move(staging, Path.Combine(_root, id.ToString("D")));
            return asset;
        }
        catch
        {
            Directory.Delete(staging, recursive: true);
            throw;
        }
    }

    public (Stream Content, string Type)? Open(Guid id)
    {
        if (ReadAsset(id) is not { } asset) return null;
        var content = File.OpenRead(Path.Combine(_root, asset.StorageKey));
        try
        {
            if (Convert.ToHexStringLower(SHA256.HashData(content)) != asset.Sha256)
            {
                content.Dispose();
                return null;
            }
            content.Position = 0;
            return (content, asset.Type);
        }
        catch
        {
            content.Dispose();
            throw;
        }
    }

    private Asset? ReadAsset(Guid id)
    {
        var directory = Path.Combine(_root, id.ToString("D"));
        var path = Path.Combine(directory, Metadata);
        try
        {
            if (File.GetAttributes(directory).HasFlag(FileAttributes.ReparsePoint) ||
                (File.GetAttributes(path) & (FileAttributes.ReparsePoint | FileAttributes.Directory)) != 0) return null;

            // Sharing delete allows a concurrent atomic replacement on Windows; this reader keeps its snapshot.
            using var input = File.Open(path, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete);
            if (input.Length is <= 0 or > 16384) return null;
            var asset = JsonSerializer.Deserialize<Asset>(input);
            if (asset is null || asset.Id != id || asset.Size is <= 0 or > MaxFileBytes ||
                asset.Sha256 is not { Length: 64 } || !asset.Sha256.All(char.IsAsciiHexDigitLower) ||
                !ValidText(asset.Name, 160) || !ValidName(asset.Name) || !MediaSignatures.MatchesName(asset.Type, asset.Name) ||
                !ValidText(asset.Alt, 512) || !ValidText(asset.Tags, 512)) return null;

            var blob = new FileInfo(Path.Combine(_root, asset.StorageKey));
            return blob.Exists && !blob.Attributes.HasFlag(FileAttributes.ReparsePoint) && blob.Length == asset.Size
                ? asset : null;
        }
        catch (FileNotFoundException) { return null; }
        catch (DirectoryNotFoundException) { return null; }
        catch (JsonException) { return null; }
    }

    private static FileStream CreatePrivateFile(string path, FileOptions options = FileOptions.None)
    {
        var settings = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.ReadWrite,
            Share = FileShare.None, Options = options };
        if (!OperatingSystem.IsWindows())
            settings.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
        return new FileStream(path, settings);
    }

    private static void WriteMetadata(string path, Asset asset, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        using var output = CreatePrivateFile(path);
        JsonSerializer.Serialize(output, asset);
        output.Flush(flushToDisk: true);
        ct.ThrowIfCancellationRequested();
    }

    private static async Task ReplaceMetadataAsync(string source, string target, CancellationToken ct)
    {
        // Windows can briefly deny replacement while another reader or writer holds the old file.
        // Retry only the atomic rename; never unlink the current manifest to make room.
        for (int delay = 5; ; delay *= 2)
        {
            ct.ThrowIfCancellationRequested();
            try
            {
                File.Move(source, target, overwrite: true);
                return;
            }
            catch (Exception ex) when (OperatingSystem.IsWindows() && delay <= 160 &&
                ex is UnauthorizedAccessException or IOException { HResult: unchecked((int)0x80070020) })
            {
                await Task.Delay(delay, ct);
            }
        }
    }

    private static async Task<string> CopyAndHashAsync(Stream source, Stream destination, CancellationToken ct)
    {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var buffer = ArrayPool<byte>.Shared.Rent(65536);
        try
        {
            var remaining = MaxFileBytes;
            while (true)
            {
                ct.ThrowIfCancellationRequested();
                int count = await source.ReadAsync(buffer.AsMemory(0, Math.Min(buffer.Length, remaining + 1)), ct);
                if (count == 0) break;
                if (count > remaining)
                    throw new ArgumentException("حجم فایل نباید بیشتر از ۳۲ مگابایت باشد.");
                remaining -= count;
                hash.AppendData(buffer, 0, count);
                await destination.WriteAsync(buffer.AsMemory(0, count), ct);
            }
            return Convert.ToHexStringLower(hash.GetHashAndReset());
        }
        finally
        {
            ArrayPool<byte>.Shared.Return(buffer, clearArray: true);
        }
    }

    private static bool ValidText(string value, int limit) => value is not null && value.Length <= limit &&
        !value.Any(c => char.IsControl(c) || c is '<' or '>' or >= '\u2028' and <= '\u202e' or >= '\u2066' and <= '\u2069') &&
        !value.EnumerateRunes().Contains(Rune.ReplacementChar);

    private static bool ValidName(string name) => !string.IsNullOrWhiteSpace(name) && !name.StartsWith('.') &&
        !name.EndsWith('.') && name.AsSpan().IndexOfAny("/\\:\"|?*") < 0 &&
        name.Any(c => !char.IsWhiteSpace(c) && char.GetUnicodeCategory(c) != System.Globalization.UnicodeCategory.Format);
}
