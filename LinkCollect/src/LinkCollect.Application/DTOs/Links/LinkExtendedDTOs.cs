namespace LinkCollect.Application.DTOs.Links;

public class UrlMetadataDto
{
    public string Url { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string? Image { get; set; }
    public string Domain { get; set; } = string.Empty;
    public string? Favicon { get; set; }
    public string? SiteName { get; set; }
    public List<string> Keywords { get; set; } = new();
}

public class DuplicateCheckDto
{
    public bool Exists { get; set; }
    public LinkDto? Link { get; set; }
    public string? CollectionName { get; set; }
    public string? MatchReason { get; set; }
}

public class LinkStatusDto
{
    public int LinkId { get; set; }
    public string Url { get; set; } = string.Empty;
    public int StatusCode { get; set; }
    public bool IsAlive { get; set; }
    public long ResponseTimeMs { get; set; }
    public string? StatusText { get; set; }
}

public class BulkLinkActionDto
{
    public List<int> LinkIds { get; set; } = new();
    public string Action { get; set; } = string.Empty; // "delete" | "move" | "archive" | "unarchive" | "favorite" | "unfavorite" | "readLater" | "unreadLater" | "addTag" | "removeTag" | "makePublic" | "makePrivate"
    public int? TargetCollectionId { get; set; }
    public string? Tag { get; set; }
}

public class TagSummaryDto
{
    public string Name { get; set; } = string.Empty;
    public int Count { get; set; }
}

public class RenameOrMergeTagDto
{
    [System.ComponentModel.DataAnnotations.Required]
    [System.ComponentModel.DataAnnotations.MaxLength(100)]
    public string SourceTag { get; set; } = string.Empty;

    [System.ComponentModel.DataAnnotations.Required]
    [System.ComponentModel.DataAnnotations.MaxLength(100)]
    public string TargetTag { get; set; } = string.Empty;
}

public class TagRenameResultDto
{
    public string SourceTag { get; set; } = string.Empty;
    public string TargetTag { get; set; } = string.Empty;
    public bool MergedIntoExisting { get; set; }
    public int AffectedLinksCount { get; set; }
}

public class TagDeleteResultDto
{
    public string TagName { get; set; } = string.Empty;
    public int RemovedLinksCount { get; set; }
}

public class BulkActionResultDto
{
    public int SuccessCount { get; set; }
    public int FailedCount { get; set; }
    public string Message { get; set; } = string.Empty;
}

public class PublicCollectionDto
{
    public string ShareSlug { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string AuthorName { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public int LinksCount { get; set; }
    public List<LinkDto> Links { get; set; } = new();
}

public class PagedResult<T>
{
    public List<T> Items { get; set; } = new();
    public int Page { get; set; }
    public int PageSize { get; set; }
    public int TotalCount { get; set; }
    public int TotalPages { get; set; }
    public bool HasPreviousPage { get; set; }
    public bool HasNextPage { get; set; }
}

public class UrlSafetyDto
{
    public string Url { get; set; } = string.Empty;
    public string Status { get; set; } = "Safe"; // "Safe" | "Caution" | "Warning"
    public List<string> Warnings { get; set; } = new();
    public string Notes { get; set; } = string.Empty;
}

public class LinkSummaryDto
{
    public int LinkId { get; set; }
    public string Url { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public List<string> KeyTopics { get; set; } = new();
    public int ReadingMinutes { get; set; } = 1;
    public DateTime SummarizedAt { get; set; }
    public bool FromCache { get; set; }
}

public class HealthScanResultDto
{
    public int CheckedCount { get; set; }
    public int AliveCount { get; set; }
    public int BrokenCount { get; set; }
    public List<LinkStatusDto> Results { get; set; } = new();
}

public class SemanticSearchHitDto
{
    public LinkDto Link { get; set; } = null!;
    public double Score { get; set; }
    public List<string> MatchedSignals { get; set; } = new();
}
