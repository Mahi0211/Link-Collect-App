using LinkCollect.Application.DTOs.Links;

namespace LinkCollect.Application.Common.Interfaces;

public interface ILinkService
{
    Task<List<LinkDto>> GetUserLinksAsync(
        int userId,
        int? collectionId = null,
        string? view = null, // "favorites" | "readLater" | "archive" | "topRated" | "rewatch" | "watched"
        string? tag = null,
        string? search = null,
        string? sort = null,
        CancellationToken cancellationToken = default);

    Task<PagedResult<LinkDto>> GetUserLinksPagedAsync(
        int userId,
        int? collectionId = null,
        string? view = null,
        string? tag = null,
        string? search = null,
        string? sort = null,
        int page = 1,
        int pageSize = 24,
        CancellationToken cancellationToken = default);

    Task<LinkDto> GetLinkByIdAsync(int userId, int linkId, CancellationToken cancellationToken = default);
    Task<List<LinkDto>> GetTrashLinksAsync(int userId, CancellationToken cancellationToken = default);
    Task<LinkDto> CreateLinkAsync(int userId, CreateLinkDto request, CancellationToken cancellationToken = default);
    Task<LinkDto> UpdateLinkAsync(int userId, int linkId, UpdateLinkDto request, CancellationToken cancellationToken = default);
    Task DeleteLinkAsync(int userId, int linkId, bool permanent = false, CancellationToken cancellationToken = default);
    Task<LinkDto> RestoreLinkAsync(int userId, int linkId, CancellationToken cancellationToken = default);
    Task<int> EmptyTrashAsync(int userId, CancellationToken cancellationToken = default);

    Task<LinkDto> ToggleFavoriteAsync(int userId, int linkId, CancellationToken cancellationToken = default);
    Task<LinkDto> ToggleReadLaterAsync(int userId, int linkId, CancellationToken cancellationToken = default);
    Task<LinkDto> ToggleArchiveAsync(int userId, int linkId, CancellationToken cancellationToken = default);
    Task<LinkDto> ToggleWatchedAsync(int userId, int linkId, CancellationToken cancellationToken = default);
    Task<LinkDto> RateLinkAsync(int userId, int linkId, int rating, CancellationToken cancellationToken = default);

    Task<int> SeedUserDataAsync(int userId, SeedUserImportDto seedData, CancellationToken cancellationToken = default);

    Task<DuplicateCheckDto> CheckDuplicateAsync(int userId, string url, CancellationToken cancellationToken = default);
    Task<BulkActionResultDto> ExecuteBulkActionAsync(int userId, BulkLinkActionDto request, CancellationToken cancellationToken = default);
    Task<int> ImportBatchLinksAsync(int userId, List<CreateLinkDto> links, CancellationToken cancellationToken = default);
    Task<PublicCollectionDto> GetPublicCollectionAsync(string shareSlug, CancellationToken cancellationToken = default);

    Task<List<TagSummaryDto>> GetUserTagsAsync(int userId, CancellationToken cancellationToken = default);
    Task<TagRenameResultDto> RenameOrMergeTagAsync(int userId, RenameOrMergeTagDto request, CancellationToken cancellationToken = default);
    Task<TagDeleteResultDto> DeleteTagAsync(int userId, string tagName, CancellationToken cancellationToken = default);

    Task RecordLinkStatusAsync(int userId, LinkStatusDto status, CancellationToken cancellationToken = default);
    Task<LinkSummaryDto> SummarizeLinkAsync(int userId, int linkId, bool forceRefresh = false, CancellationToken cancellationToken = default);
    Task<HealthScanResultDto> RunHealthScanAsync(int userId, int? collectionId = null, int maxLinks = 25, CancellationToken cancellationToken = default);
    Task<List<SemanticSearchHitDto>> SemanticSearchAsync(int userId, string query, int limit = 24, CancellationToken cancellationToken = default);
}
