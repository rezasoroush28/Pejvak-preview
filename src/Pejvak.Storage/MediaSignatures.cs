using static System.Buffers.Binary.BinaryPrimitives;

namespace Pejvak.Storage;

// Inspect the staged bytes, never a client MIME type or filename. These are bounded structural
// checks, not decoders. Unknown containers, tracks and active formats are not upload types.
internal sealed class MediaSignatures(Stream file)
{
    private const string Png = "image/png", Jpeg = "image/jpeg", WebP = "image/webp";
    private const string Wave = "audio/wav", Mp3 = "audio/mpeg", M4A = "audio/mp4", Mp4 = "video/mp4";

    // A title needs no extension. If it ends like a filename, allow only a suffix for the detected type.
    internal static bool MatchesName(string type, string name)
    {
        var suffix = Path.GetExtension(name).ToLowerInvariant();
        bool title = suffix.Length < 2 || !char.IsAsciiLetter(suffix[1]) || suffix.Any(char.IsWhiteSpace);
        return type switch
        {
            Png => title || suffix == ".png",
            Jpeg => title || suffix is ".jpg" or ".jpeg" or ".jfif",
            WebP => title || suffix == ".webp",
            Wave => title || suffix is ".wav" or ".wave",
            Mp3 => title || suffix == ".mp3",
            M4A => title || suffix is ".m4a" or ".mp4",
            Mp4 => title || suffix is ".mp4" or ".m4v",
            _ => false
        };
    }

    internal string? Detect()
    {
        Span<byte> header = stackalloc byte[12];
        if (!Read(0, header)) return null;
        if (header[0] == 0x89 && header[1..].StartsWith("PNG\r\n\x1a\n"u8))
            return IsPng() ? Png : null;
        if (header is [0xff, 0xd8, 0xff, ..]) return IsJpeg() ? Jpeg : null;
        if (header.StartsWith("RIFF"u8) && ReadInt32LittleEndian(header[4..]) == file.Length - 8)
        {
            if (header[8..].SequenceEqual("WAVE"u8) && ValidRiff(audio: true)) return Wave;
            if (header[8..].SequenceEqual("WEBP"u8) && ValidRiff(audio: false)) return WebP;
            return null;
        }
        if (header[4..8].SequenceEqual("ftyp"u8)) return Mp4Type(header);
        return IsMp3(header) ? Mp3 : null;
    }

    private bool Read(int offset, Span<byte> target)
    {
        if (offset < 0 || offset > file.Length - target.Length) return false;
        file.Position = offset;
        file.ReadExactly(target);
        return true;
    }

    private bool IsPng()
    {
        Span<byte> data = stackalloc byte[17];
        if (!Read(8, data) || ReadInt32BigEndian(data) != 13 || !data[4..8].SequenceEqual("IHDR"u8) ||
            ReadInt32BigEndian(data[8..]) <= 0 || ReadInt32BigEndian(data[12..]) <= 0 ||
            data[16] is not (1 or 2 or 4 or 8 or 16)) return false;

        bool pixels = false;
        int offset = 33;
        for (int i = 0; i < 8192 && Read(offset, data[..8]); i++)
        {
            var size = ReadInt32BigEndian(data);
            if (size < 0 || size > file.Length - offset - 12) return false;
            offset += size + 12;
            if (data[4..8].SequenceEqual("IDAT"u8) && size > 0) pixels = true;
            if (data[4..8].SequenceEqual("IEND"u8)) return pixels && size == 0 && offset == file.Length;
        }
        return false;
    }

    private bool IsJpeg()
    {
        Span<byte> segment = stackalloc byte[9];
        if (!Read((int)file.Length - 2, segment[..2]) || segment[..2] is not [0xff, 0xd9]) return false;
        bool frame = false;
        int offset = 2;
        for (int i = 0; i < 1024 && Read(offset, segment); i++)
        {
            int size = ReadUInt16BigEndian(segment[2..]);
            if (segment[0] != 0xff || size < 2 || offset + size + 2 >= file.Length - 2) return false;
            if (segment[1] is 0xc0 or 0xc1 or 0xc2)
                frame = size >= 11 && ReadUInt16BigEndian(segment[5..]) > 0 && ReadUInt16BigEndian(segment[7..]) > 0;
            if (segment[1] == 0xda) return frame && size >= 8;
            offset += size + 2;
        }
        return false;
    }

    private bool ValidRiff(bool audio)
    {
        Span<byte> chunk = stackalloc byte[24];
        int offset = 12;
        bool format = false, payload = false;
        for (int i = 0; i < 1024 && Read(offset, chunk[..8]); i++)
        {
            int size = ReadInt32LittleEndian(chunk[4..]);
            offset += 8;
            if (size < 0 || size > file.Length - offset) return false;
            if (audio)
            {
                if (chunk.StartsWith("fmt "u8))
                    format = size >= 16 && Read(offset, chunk[8..]) && ReadUInt16LittleEndian(chunk[8..]) is 1 or 3 &&
                        ReadUInt16LittleEndian(chunk[10..]) > 0 && ReadInt32LittleEndian(chunk[12..]) > 0 &&
                        ReadUInt16LittleEndian(chunk[22..]) is 8 or 16 or 24 or 32 or 64;
                if (chunk.StartsWith("data"u8)) payload = format && size > 0;
            }
            else if (chunk.StartsWith("VP8 "u8))
                payload = size > 10 && Read(offset, chunk[..10]) && chunk[3..6] is [0x9d, 0x01, 0x2a];
            else if (chunk.StartsWith("VP8L"u8))
                payload = size > 5 && Read(offset, chunk[..1]) && chunk[0] == 0x2f;
            offset += size + (size & 1);
        }
        return payload && offset == file.Length;
    }

    private bool IsMp3(ReadOnlySpan<byte> header)
    {
        int offset = 0;
        if (header.StartsWith("ID3"u8))
        {
            if (header[3] is < 2 or > 4 || header[6..10].ContainsAnyInRange((byte)128, byte.MaxValue)) return false;
            int tagSize = (header[6] << 21) | (header[7] << 14) | (header[8] << 7) | header[9];
            offset = 10 + tagSize + (header[3] == 4 && (header[5] & 16) != 0 ? 10 : 0);
        }

        // An ID3 tag or a sync word alone does not establish MPEG Layer III audio.
        ReadOnlySpan<int> mpeg1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
        ReadOnlySpan<int> mpeg2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
        ReadOnlySpan<int> rates = [44100, 48000, 32000];
        Span<byte> frame = stackalloc byte[4];
        for (int i = 0; i < 2; i++)
        {
            if (!Read(offset, frame) || frame[0] != 0xff || (frame[1] & 0xe6) != 0xe2) return false;
            int version = (frame[1] >> 3) & 3, bitrate = frame[2] >> 4, rate = (frame[2] >> 2) & 3;
            if (version == 1 || bitrate is 0 or 15 || rate == 3) return false;
            int sampleRate = rates[rate] / (version == 3 ? 1 : version == 2 ? 2 : 4);
            int factor = version == 3 ? 144000 * mpeg1[bitrate] : 72000 * mpeg2[bitrate];
            offset += factor / sampleRate + ((frame[2] >> 1) & 1);
        }
        return offset <= file.Length;
    }

    private string? Mp4Type(ReadOnlySpan<byte> header)
    {
        int start = ReadInt32BigEndian(header);
        var brand = header[8..12];
        if (start < 16 || start % 4 != 0 || start > file.Length ||
            !(brand.SequenceEqual("isom"u8) || brand.SequenceEqual("iso2"u8) || brand.SequenceEqual("mp41"u8) ||
              brand.SequenceEqual("mp42"u8) || brand.SequenceEqual("M4A "u8) || brand.SequenceEqual("avc1"u8))) return null;

        // Skip media data by declared box size, even when moov comes after it.
        if (!FindBox(start, (int)file.Length, "mdat"u8, out _, out _) ||
            !FindBox(start, (int)file.Length, "moov"u8, out int cursor, out int end)) return null;
        Span<byte> handler = stackalloc byte[4];
        bool audio = false;
        for (int i = 0; i < 32 && FindBox(cursor, end, "trak"u8, out int track, out int next); i++)
        {
            cursor = next;
            if (!FindBox(track, next, "mdia"u8, out int media, out int mediaEnd) ||
                !FindBox(media, mediaEnd, "hdlr"u8, out int info, out int infoEnd) ||
                infoEnd - info < 24 || !Read(info + 8, handler)) return null;
            if (handler.SequenceEqual("vide"u8)) return Mp4;
            if (handler.SequenceEqual("soun"u8)) audio = true;
        }
        return audio ? M4A : null;
    }

    private bool FindBox(int offset, int end, ReadOnlySpan<byte> kind, out int body, out int next)
    {
        Span<byte> box = stackalloc byte[8];
        body = next = 0;
        for (int i = 0; i < 1024 && offset <= end - 8 && Read(offset, box); i++)
        {
            int size = ReadInt32BigEndian(box);
            if (size < 8 || size > end - offset) return false;
            body = offset + 8;
            next = offset + size;
            if (box[4..].SequenceEqual(kind)) return next > body;
            offset = next;
        }
        return false;
    }
}
