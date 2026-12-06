using System.Security.Cryptography;

namespace LinkCollect.Domain.Entities;

public class Collection
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int? ParentCollectionId { get; set; }
    public bool IsPublic { get; set; }
    public string? ShareSlug { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    // Navigation properties
    public User? User { get; set; }
    public Collection? ParentCollection { get; set; }
    public ICollection<Collection> ChildCollections { get; set; } = new List<Collection>();
    public ICollection<LinkItem> Links { get; set; } = new List<LinkItem>();
    public ICollection<CollectionRating> Ratings { get; set; } = new List<CollectionRating>();

    /// <summary>
    /// Generates an unguessable 128-bit URL-safe slug for public collection sharing.
    /// </summary>
    public static string GenerateShareSlug()
    {
        Span<byte> bytes = stackalloc byte[16];
        RandomNumberGenerator.Fill(bytes);
        return Convert.ToBase64String(bytes)
            .Replace("+", "-")
            .Replace("/", "_")
            .TrimEnd('=');
    }
}
