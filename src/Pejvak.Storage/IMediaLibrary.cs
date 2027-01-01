namespace Pejvak.Storage;

public sealed record Asset(Guid Id, string Name, string Alt, string Tags, string Type,
    long Size, string Sha256, DateTimeOffset CreatedUtc)
{
    public string Url => $"/media/{Id:D}";
    public string StorageKey => $"{Id:D}/content.bin";
}

public interface IMediaLibrary
{
    IReadOnlyList<Asset> List();

    /// <summary>Supply either a new upload (caller retains ownership) or an existing asset URL for a metadata edit.</summary>
    Task<Asset> SaveAsync(Stream? file, string name, string alt, string tags, string? url, CancellationToken ct);

    /// <summary>Returns a seekable stream owned by the caller, or null for missing or invalid assets.</summary>
    (Stream Content, string Type)? Open(Guid id);
}
