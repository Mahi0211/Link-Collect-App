namespace LinkCollect.Domain.Entities;

public class LinkItem
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public int? CollectionId { get; set; }

    public string Url { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Domain { get; set; } = string.Empty;
    public string Notes { get; set; } = string.Empty;
    public string? ThumbnailUrl { get; set; }
    public bool IsPublic { get; set; }

    public bool IsFavorite { get; set; }
    public bool IsReadLater { get; set; }
    public bool IsArchived { get; set; }
    public bool IsDeleted { get; set; }
    public DateTime? DeletedAt { get; set; }

    public string? CanonicalUrlHash { get; set; }
    public string? Summary { get; set; }
    public string? KeyTopicsJson { get; set; }
    public DateTime? SummarizedAt { get; set; }
    public bool? IsAlive { get; set; }
    public int? LastHttpStatus { get; set; }
    public DateTime? LastCheckedAt { get; set; }
    public string? SafetyStatus { get; set; }
    public string? SafetyNotes { get; set; }

    public int Rating { get; set; }
    public string Review { get; set; } = string.Empty;
    public bool Watched { get; set; }
    public int WatchCount { get; set; }
    public bool RewatchWorthy { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    // Navigation properties
    public User? User { get; set; }
    public Collection? Collection { get; set; }
    public ICollection<LinkTag> LinkTags { get; set; } = new List<LinkTag>();
}
