using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using LinkCollect.Application.Common.Exceptions;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Application.DTOs.Links;
using LinkCollect.Domain.Entities;

namespace LinkCollect.Application.Services;

public class LinkService : ILinkService
{
    private readonly IApplicationDbContext _context;
    private readonly IMetadataService _metadataService;
    private readonly ILinkEnrichmentQueue? _enrichmentQueue;

    public LinkService(
        IApplicationDbContext context,
        IMetadataService metadataService,
        ILinkEnrichmentQueue? enrichmentQueue = null)
    {
        _context = context;
        _metadataService = metadataService;
        _enrichmentQueue = enrichmentQueue;
    }

    public async Task<List<LinkDto>> GetUserLinksAsync(
        int userId,
        int? collectionId = null,
        string? view = null,
        string? tag = null,
        string? search = null,
        string? sort = null,
        CancellationToken cancellationToken = default)
    {
        var filteredQuery = BuildFilteredLinksQuery(userId, collectionId, view, tag, search);
        var items = await ApplyIncludesAndSorting(filteredQuery, sort).ToListAsync(cancellationToken);

        return items.Select(MapToDto).ToList();
    }

    public async Task<PagedResult<LinkDto>> GetUserLinksPagedAsync(
        int userId,
        int? collectionId = null,
        string? view = null,
        string? tag = null,
        string? search = null,
        string? sort = null,
        int page = 1,
        int pageSize = 24,
        CancellationToken cancellationToken = default)
    {
        var safePage = Math.Max(1, page);
        var safePageSize = Math.Clamp(pageSize, 1, 100);

        var filteredQuery = BuildFilteredLinksQuery(userId, collectionId, view, tag, search);
        var totalCount = await filteredQuery.CountAsync(cancellationToken);
        var totalPages = totalCount == 0 ? 0 : (int)Math.Ceiling(totalCount / (double)safePageSize);

        var items = totalCount == 0 || safePage > totalPages
            ? new List<LinkItem>()
            : await ApplyIncludesAndSorting(filteredQuery, sort)
                .Skip((safePage - 1) * safePageSize)
                .Take(safePageSize)
                .ToListAsync(cancellationToken);

        return new PagedResult<LinkDto>
        {
            Items = items.Select(MapToDto).ToList(),
            Page = safePage,
            PageSize = safePageSize,
            TotalCount = totalCount,
            TotalPages = totalPages,
            HasPreviousPage = safePage > 1 && totalCount > 0,
            HasNextPage = totalPages > 0 && safePage < totalPages
        };
    }

    private IQueryable<LinkItem> BuildFilteredLinksQuery(
        int userId,
        int? collectionId,
        string? view,
        string? tag,
        string? search)
    {
        var query = _context.Links
            .AsNoTracking()
            .Where(l => l.UserId == userId);

        // Filter by collection
        if (collectionId.HasValue && collectionId.Value > 0)
        {
            query = query.Where(l => l.CollectionId == collectionId.Value);
        }

        // Filter by view
        if (!string.IsNullOrWhiteSpace(view))
        {
            switch (view.ToLowerInvariant())
            {
                case "trash":
                    query = query.Where(l => l.IsDeleted);
                    break;
                case "favorites":
                    query = query.Where(l => !l.IsDeleted && l.IsFavorite && !l.IsArchived);
                    break;
                case "readlater":
                    query = query.Where(l => !l.IsDeleted && l.IsReadLater && !l.IsArchived);
                    break;
                case "archive":
                    query = query.Where(l => !l.IsDeleted && l.IsArchived);
                    break;
                case "toprated":
                    query = query.Where(l => !l.IsDeleted && l.Rating >= 4 && !l.IsArchived);
                    break;
                case "rewatch":
                case "rewatchworthy":
                    query = query.Where(l => !l.IsDeleted && l.RewatchWorthy && !l.IsArchived);
                    break;
                case "watched":
                    query = query.Where(l => !l.IsDeleted && l.Watched && !l.IsArchived);
                    break;
                case "everything":
                    // Include both active and archived non-deleted bookmarks for full workspace sync
                    query = query.Where(l => !l.IsDeleted);
                    break;
                case "all":
                default:
                    // In default "all" view, do not display archived or trashed items
                    query = query.Where(l => !l.IsDeleted && !l.IsArchived);
                    break;
            }
        }
        else
        {
            query = query.Where(l => !l.IsDeleted && !l.IsArchived);
        }

        // Filter by tag
        if (!string.IsNullOrWhiteSpace(tag))
        {
            var tagLower = tag.Trim().ToLower();
            query = query.Where(l => l.LinkTags.Any(lt => lt.Tag != null && lt.Tag.Name.ToLower() == tagLower));
        }

        // Search query
        if (!string.IsNullOrWhiteSpace(search))
        {
            var searchLower = search.Trim().ToLower();
            query = query.Where(l =>
                l.Title.ToLower().Contains(searchLower) ||
                l.Url.ToLower().Contains(searchLower) ||
                l.Domain.ToLower().Contains(searchLower) ||
                l.Notes.ToLower().Contains(searchLower) ||
                l.LinkTags.Any(lt => lt.Tag != null && lt.Tag.Name.ToLower().Contains(searchLower))
            );
        }

        return query;
    }

    private static IQueryable<LinkItem> ApplyIncludesAndSorting(IQueryable<LinkItem> query, string? sort)
    {
        var withIncludes = query
            .Include(l => l.Collection)
            .Include(l => l.LinkTags)
                .ThenInclude(lt => lt.Tag);

        return (sort?.ToLowerInvariant()) switch
        {
            "oldest" => withIncludes.OrderBy(l => l.CreatedAt).ThenBy(l => l.Id),
            "alphabetical" => withIncludes.OrderBy(l => l.Title).ThenByDescending(l => l.Id),
            "domain" => withIncludes.OrderBy(l => l.Domain).ThenByDescending(l => l.Id),
            "toprated" => withIncludes.OrderByDescending(l => l.Rating).ThenByDescending(l => l.CreatedAt).ThenByDescending(l => l.Id),
            "mostviewed" => withIncludes.OrderByDescending(l => l.WatchCount).ThenByDescending(l => l.CreatedAt).ThenByDescending(l => l.Id),
            _ => withIncludes.OrderByDescending(l => l.CreatedAt).ThenByDescending(l => l.Id)
        };
    }

    public async Task<LinkDto> GetLinkByIdAsync(int userId, int linkId, CancellationToken cancellationToken = default)
    {
        var item = await _context.Links
            .AsNoTracking()
            .Include(l => l.Collection)
            .Include(l => l.LinkTags)
                .ThenInclude(lt => lt.Tag)
            .FirstOrDefaultAsync(l => l.Id == linkId && l.UserId == userId && !l.IsDeleted, cancellationToken);

        if (item == null)
        {
            throw new NotFoundException("Link not found.");
        }

        return MapToDto(item);
    }

    public async Task<List<LinkDto>> GetTrashLinksAsync(int userId, CancellationToken cancellationToken = default)
    {
        var items = await _context.Links
            .AsNoTracking()
            .Include(l => l.Collection)
            .Include(l => l.LinkTags)
                .ThenInclude(lt => lt.Tag)
            .Where(l => l.UserId == userId && l.IsDeleted)
            .OrderByDescending(l => l.DeletedAt ?? l.UpdatedAt)
            .ThenByDescending(l => l.Id)
            .ToListAsync(cancellationToken);

        return items.Select(MapToDto).ToList();
    }

    public async Task<LinkDto> CreateLinkAsync(int userId, CreateLinkDto request, CancellationToken cancellationToken = default)
    {
        var url = NormalizeAndValidateHttpUrl(request.Url, "Link URL");
        if (request.Rating < 0 || request.Rating > 5)
        {
            throw new BadRequestException("Rating must be between 0 and 5.");
        }

        var domain = ExtractDomain(url);
        var title = !string.IsNullOrWhiteSpace(request.Title) ? request.Title.Trim() : GetFallbackTitle(url, domain);
        var thumbnailUrl = request.ThumbnailUrl != null
            ? SanitizeOptionalThumbnailUrl(request.ThumbnailUrl)
            : await TryScrapeThumbnailAsync(url, cancellationToken);

        int? collectionId = null;
        if (request.CollectionId.HasValue)
        {
            if (request.CollectionId.Value < 0)
            {
                throw new BadRequestException("Invalid collection identifier.");
            }
            if (request.CollectionId.Value > 0)
            {
                await ValidateCollectionOwnershipAsync(userId, request.CollectionId.Value, cancellationToken);
                collectionId = request.CollectionId.Value;
            }
        }
        if (!collectionId.HasValue && !string.IsNullOrWhiteSpace(request.CollectionName))
        {
            var col = await GetOrCreateCollectionByNameAsync(userId, request.CollectionName, cancellationToken);
            collectionId = col.Id;
        }

        var canonicalHash = ComputeCanonicalUrlHash(url);
        var safety = _metadataService.EvaluateUrlSafety(url);

        var linkItem = new LinkItem
        {
            UserId = userId,
            CollectionId = collectionId,
            Url = url,
            CanonicalUrlHash = canonicalHash,
            SafetyStatus = safety.Status,
            SafetyNotes = safety.Notes,
            Title = title,
            Domain = domain,
            Notes = request.Notes?.Trim() ?? string.Empty,
            ThumbnailUrl = thumbnailUrl,
            IsPublic = request.IsPublic ?? false,
            IsFavorite = request.IsFavorite,
            IsReadLater = request.IsReadLater,
            IsArchived = request.IsArchived,
            Rating = request.Rating,
            Review = request.Review?.Trim() ?? string.Empty,
            Watched = request.Watched,
            WatchCount = Math.Max(0, request.WatchCount),
            RewatchWorthy = request.RewatchWorthy || request.Rating >= 4,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        _context.Links.Add(linkItem);
        await _context.SaveChangesAsync(cancellationToken);

        // Handle tags
        if (request.CustomTags != null && request.CustomTags.Count > 0)
        {
            await AttachTagsAsync(userId, linkItem, request.CustomTags, cancellationToken);
            await _context.SaveChangesAsync(cancellationToken);
        }

        if (_enrichmentQueue != null)
        {
            await _enrichmentQueue.QueueLinkEnrichmentAsync(linkItem.Id, cancellationToken);
        }

        // Reload with navigation properties
        return await GetLinkByIdAsync(userId, linkItem.Id, cancellationToken);
    }

    public async Task<LinkDto> UpdateLinkAsync(int userId, int linkId, UpdateLinkDto request, CancellationToken cancellationToken = default)
    {
        var linkItem = await _context.Links
            .Include(l => l.Collection)
            .Include(l => l.LinkTags)
                .ThenInclude(lt => lt.Tag)
            .FirstOrDefaultAsync(l => l.Id == linkId && l.UserId == userId && !l.IsDeleted, cancellationToken);

        if (linkItem == null)
        {
            throw new NotFoundException("Link not found.");
        }

        var urlChanged = false;
        if (request.Url != null)
        {
            var trimmedUrl = NormalizeAndValidateHttpUrl(request.Url, "Link URL");
            urlChanged = !string.Equals(trimmedUrl, linkItem.Url, StringComparison.OrdinalIgnoreCase);
            linkItem.Url = trimmedUrl;
            linkItem.Domain = ExtractDomain(linkItem.Url);
            linkItem.CanonicalUrlHash = ComputeCanonicalUrlHash(trimmedUrl);
            var updatedSafety = _metadataService.EvaluateUrlSafety(trimmedUrl);
            linkItem.SafetyStatus = updatedSafety.Status;
            linkItem.SafetyNotes = updatedSafety.Notes;
            if (urlChanged)
            {
                linkItem.Summary = null;
                linkItem.KeyTopicsJson = null;
                linkItem.SummarizedAt = null;
            }
        }

        if (request.Title != null)
        {
            linkItem.Title = request.Title.Trim();
        }

        if (request.Notes != null)
        {
            linkItem.Notes = request.Notes.Trim();
        }

        if (request.ThumbnailUrl != null)
        {
            linkItem.ThumbnailUrl = SanitizeOptionalThumbnailUrl(request.ThumbnailUrl);
        }
        else if (urlChanged)
        {
            linkItem.ThumbnailUrl = await TryScrapeThumbnailAsync(linkItem.Url, cancellationToken);
        }

        if (request.IsPublic.HasValue)
        {
            linkItem.IsPublic = request.IsPublic.Value;
        }

        if (request.CollectionId.HasValue)
        {
            if (request.CollectionId.Value < 0)
            {
                throw new BadRequestException("Invalid collection identifier.");
            }
            if (request.CollectionId.Value > 0)
            {
                await ValidateCollectionOwnershipAsync(userId, request.CollectionId.Value, cancellationToken);
                linkItem.CollectionId = request.CollectionId.Value;
            }
            else
            {
                linkItem.CollectionId = null;
            }
        }
        else if (!string.IsNullOrWhiteSpace(request.CollectionName))
        {
            var col = await GetOrCreateCollectionByNameAsync(userId, request.CollectionName, cancellationToken);
            linkItem.CollectionId = col.Id;
        }

        if (request.IsFavorite.HasValue) linkItem.IsFavorite = request.IsFavorite.Value;
        if (request.IsReadLater.HasValue) linkItem.IsReadLater = request.IsReadLater.Value;
        if (request.IsArchived.HasValue) linkItem.IsArchived = request.IsArchived.Value;

        if (request.Rating.HasValue)
        {
            if (request.Rating.Value < 0 || request.Rating.Value > 5)
            {
                throw new BadRequestException("Rating must be between 0 and 5.");
            }
            linkItem.Rating = request.Rating.Value;
            if (linkItem.Rating >= 4)
            {
                linkItem.RewatchWorthy = true;
            }
        }

        if (request.Review != null) linkItem.Review = request.Review.Trim();
        if (request.Watched.HasValue) linkItem.Watched = request.Watched.Value;
        if (request.WatchCount.HasValue) linkItem.WatchCount = Math.Max(0, request.WatchCount.Value);
        if (request.RewatchWorthy.HasValue) linkItem.RewatchWorthy = request.RewatchWorthy.Value;

        linkItem.UpdatedAt = DateTime.UtcNow;

        if (request.CustomTags != null)
        {
            _context.LinkTags.RemoveRange(linkItem.LinkTags);
            await AttachTagsAsync(userId, linkItem, request.CustomTags, cancellationToken);
        }

        await _context.SaveChangesAsync(cancellationToken);

        return await GetLinkByIdAsync(userId, linkItem.Id, cancellationToken);
    }

    public async Task DeleteLinkAsync(int userId, int linkId, bool permanent = false, CancellationToken cancellationToken = default)
    {
        var linkItem = await _context.Links
            .Include(l => l.LinkTags)
            .FirstOrDefaultAsync(l => l.Id == linkId && l.UserId == userId, cancellationToken);

        if (linkItem == null)
        {
            throw new NotFoundException("Link not found.");
        }

        if (permanent || linkItem.IsDeleted)
        {
            _context.LinkTags.RemoveRange(linkItem.LinkTags);
            _context.Links.Remove(linkItem);
        }
        else
        {
            var now = DateTime.UtcNow;
            linkItem.IsDeleted = true;
            linkItem.DeletedAt = now;
            linkItem.UpdatedAt = now;
        }

        await _context.SaveChangesAsync(cancellationToken);
    }

    public async Task<LinkDto> RestoreLinkAsync(int userId, int linkId, CancellationToken cancellationToken = default)
    {
        var linkItem = await _context.Links
            .FirstOrDefaultAsync(l => l.Id == linkId && l.UserId == userId && l.IsDeleted, cancellationToken);

        if (linkItem == null)
        {
            throw new NotFoundException("Trashed link not found.");
        }

        // Clear CollectionId cleanly if parent collection was removed while link was in Trash
        if (linkItem.CollectionId.HasValue)
        {
            var colStillExists = await _context.Collections
                .AsNoTracking()
                .AnyAsync(c => c.Id == linkItem.CollectionId.Value && c.UserId == userId, cancellationToken);
            if (!colStillExists)
            {
                linkItem.CollectionId = null;
            }
        }

        linkItem.IsDeleted = false;
        linkItem.DeletedAt = null;
        linkItem.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync(cancellationToken);

        return await GetLinkByIdAsync(userId, linkId, cancellationToken);
    }

    public async Task<int> EmptyTrashAsync(int userId, CancellationToken cancellationToken = default)
    {
        var trashedLinks = await _context.Links
            .Include(l => l.LinkTags)
            .Where(l => l.UserId == userId && l.IsDeleted)
            .ToListAsync(cancellationToken);

        if (trashedLinks.Count == 0)
        {
            return 0;
        }

        foreach (var link in trashedLinks)
        {
            if (link.LinkTags.Count > 0)
            {
                _context.LinkTags.RemoveRange(link.LinkTags);
            }
        }

        _context.Links.RemoveRange(trashedLinks);
        await _context.SaveChangesAsync(cancellationToken);
        return trashedLinks.Count;
    }

    public async Task<LinkDto> ToggleFavoriteAsync(int userId, int linkId, CancellationToken cancellationToken = default)
    {
        var link = await _context.Links.FirstOrDefaultAsync(l => l.Id == linkId && l.UserId == userId && !l.IsDeleted, cancellationToken);
        if (link == null) throw new NotFoundException("Link not found.");

        link.IsFavorite = !link.IsFavorite;
        link.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync(cancellationToken);

        return await GetLinkByIdAsync(userId, linkId, cancellationToken);
    }

    public async Task<LinkDto> ToggleReadLaterAsync(int userId, int linkId, CancellationToken cancellationToken = default)
    {
        var link = await _context.Links.FirstOrDefaultAsync(l => l.Id == linkId && l.UserId == userId && !l.IsDeleted, cancellationToken);
        if (link == null) throw new NotFoundException("Link not found.");

        link.IsReadLater = !link.IsReadLater;
        link.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync(cancellationToken);

        return await GetLinkByIdAsync(userId, linkId, cancellationToken);
    }

    public async Task<LinkDto> ToggleArchiveAsync(int userId, int linkId, CancellationToken cancellationToken = default)
    {
        var link = await _context.Links.FirstOrDefaultAsync(l => l.Id == linkId && l.UserId == userId && !l.IsDeleted, cancellationToken);
        if (link == null) throw new NotFoundException("Link not found.");

        link.IsArchived = !link.IsArchived;
        link.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync(cancellationToken);

        return await GetLinkByIdAsync(userId, linkId, cancellationToken);
    }

    public async Task<LinkDto> ToggleWatchedAsync(int userId, int linkId, CancellationToken cancellationToken = default)
    {
        var link = await _context.Links.FirstOrDefaultAsync(l => l.Id == linkId && l.UserId == userId && !l.IsDeleted, cancellationToken);
        if (link == null) throw new NotFoundException("Link not found.");

        link.Watched = !link.Watched;
        if (link.Watched && link.WatchCount == 0)
        {
            link.WatchCount = 1;
        }
        link.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync(cancellationToken);

        return await GetLinkByIdAsync(userId, linkId, cancellationToken);
    }

    public async Task<LinkDto> RateLinkAsync(int userId, int linkId, int rating, CancellationToken cancellationToken = default)
    {
        if (rating < 0 || rating > 5)
        {
            throw new BadRequestException("Rating must be between 0 and 5.");
        }

        var link = await _context.Links.FirstOrDefaultAsync(l => l.Id == linkId && l.UserId == userId && !l.IsDeleted, cancellationToken);
        if (link == null) throw new NotFoundException("Link not found.");

        link.Rating = rating;
        if (rating >= 4)
        {
            link.RewatchWorthy = true;
        }
        link.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync(cancellationToken);

        return await GetLinkByIdAsync(userId, linkId, cancellationToken);
    }

    public async Task<int> SeedUserDataAsync(int userId, SeedUserImportDto seedData, CancellationToken cancellationToken = default)
    {
        if (seedData?.Collections == null || seedData.Collections.Count == 0)
        {
            return 0;
        }

        var now = DateTime.UtcNow;
        var existingCollections = await _context.Collections
            .Where(c => c.UserId == userId)
            .ToListAsync(cancellationToken);

        var collectionsByName = new Dictionary<string, Collection>(StringComparer.OrdinalIgnoreCase);
        foreach (var c in existingCollections)
        {
            collectionsByName.TryAdd(c.Name.Trim(), c);
        }

        var missingCollections = new List<Collection>();
        foreach (var colDto in seedData.Collections)
        {
            if (string.IsNullOrWhiteSpace(colDto.CollectionName)) continue;
            var colName = colDto.CollectionName.Trim();
            if (!collectionsByName.ContainsKey(colName))
            {
                var createdCol = new Collection
                {
                    UserId = userId,
                    Name = colName,
                    ShareSlug = Collection.GenerateShareSlug(),
                    CreatedAt = now,
                    UpdatedAt = now
                };
                collectionsByName[colName] = createdCol;
                missingCollections.Add(createdCol);
            }
        }

        if (missingCollections.Count > 0)
        {
            _context.Collections.AddRange(missingCollections);
            await _context.SaveChangesAsync(cancellationToken);
        }

        var existingUrls = (await _context.Links
            .AsNoTracking()
            .Where(l => l.UserId == userId && !l.IsDeleted)
            .Select(l => l.Url)
            .ToListAsync(cancellationToken))
            .ToHashSet(StringComparer.Ordinal);

        var linksToInsert = new List<LinkItem>();
        foreach (var colDto in seedData.Collections)
        {
            if (string.IsNullOrWhiteSpace(colDto.CollectionName)) continue;
            var collection = collectionsByName[colDto.CollectionName.Trim()];

            foreach (var rawUrl in colDto.Links)
            {
                if (!IsHttpOrHttpsUrl(rawUrl)) continue;
                var url = rawUrl.Trim();
                if (!existingUrls.Add(url)) continue;

                var domain = ExtractDomain(url);
                var title = GetFallbackTitle(url, domain);

                var urlSafety = _metadataService.EvaluateUrlSafety(url);
                linksToInsert.Add(new LinkItem
                {
                    UserId = userId,
                    CollectionId = collection.Id,
                    Url = url,
                    CanonicalUrlHash = ComputeCanonicalUrlHash(url),
                    SafetyStatus = urlSafety.Status,
                    SafetyNotes = urlSafety.Notes,
                    Title = title,
                    Domain = domain,
                    CreatedAt = now,
                    UpdatedAt = now
                });
            }
        }

        if (linksToInsert.Count > 0)
        {
            _context.Links.AddRange(linksToInsert);
            await _context.SaveChangesAsync(cancellationToken);
        }

        return linksToInsert.Count;
    }

    public async Task<DuplicateCheckDto> CheckDuplicateAsync(int userId, string rawUrl, CancellationToken cancellationToken = default)
    {
        if (!IsHttpOrHttpsUrl(rawUrl))
        {
            return new DuplicateCheckDto { Exists = false };
        }

        var normalized = rawUrl.Trim().TrimEnd('/');
        var altSlash = normalized + "/";
        var canonical = CanonicalizeUrlForDuplicateCheck(rawUrl);
        var canonicalHash = ComputeCanonicalUrlHash(rawUrl);
        var youtubeId = canonical.YouTubeId;
        var hasYouTubeId = !string.IsNullOrEmpty(youtubeId);
        var youtubeLookupToken = youtubeId ?? string.Empty;

        List<string> candidateDomains = hasYouTubeId
            ? ["youtube.com", "m.youtube.com", "youtu.be", "youtube-nocookie.com"]
            : [canonical.Domain, $"www.{canonical.Domain}"];

        var candidates = await _context.Links
            .AsNoTracking()
            .Include(l => l.Collection)
            .Include(l => l.LinkTags).ThenInclude(lt => lt.Tag)
            .Where(l => l.UserId == userId && !l.IsDeleted &&
                ((!string.IsNullOrEmpty(canonicalHash) && l.CanonicalUrlHash == canonicalHash) ||
                 l.Url == normalized ||
                 l.Url == altSlash ||
                 candidateDomains.Contains(l.Domain.ToLower()) ||
                 (hasYouTubeId && l.Url.Contains(youtubeLookupToken))))
            .OrderByDescending(l => l.CreatedAt)
            .ToListAsync(cancellationToken);

        LinkItem? match = candidates.FirstOrDefault(l =>
            string.Equals(l.Url.TrimEnd('/'), normalized, StringComparison.OrdinalIgnoreCase));
        var reason = match != null ? "Exact URL match" : null;

        if (match == null && !string.IsNullOrEmpty(canonical.Key))
        {
            match = candidates.FirstOrDefault(l =>
                CanonicalizeUrlForDuplicateCheck(l.Url).Key == canonical.Key);
            if (match != null)
            {
                reason = canonical.YouTubeId != null
                    ? "Same YouTube video"
                    : "Same canonical URL";
            }
        }

        if (match == null)
        {
            return new DuplicateCheckDto { Exists = false };
        }

        return new DuplicateCheckDto
        {
            Exists = true,
            Link = MapToDto(match),
            CollectionName = match.Collection?.Name,
            MatchReason = reason
        };
    }

    private static readonly HashSet<string> TrackingQueryParams = new(StringComparer.OrdinalIgnoreCase)
    {
        "fbclid", "gclid", "dclid", "msclkid", "mc_cid", "mc_eid", "igshid", "_hsenc", "_hsmi"
    };

    private static (string Key, string Domain, string? YouTubeId) CanonicalizeUrlForDuplicateCheck(string rawUrl)
    {
        if (!Uri.TryCreate(rawUrl.Trim(), UriKind.Absolute, out var uri))
        {
            return (string.Empty, string.Empty, null);
        }

        var host = uri.Host.ToLowerInvariant();
        if (host.StartsWith("www.")) host = host[4..];

        var youtubeId = TryExtractYouTubeVideoId(uri, host);
        if (!string.IsNullOrEmpty(youtubeId))
        {
            return ($"youtube:{youtubeId}", host, youtubeId);
        }

        var path = uri.AbsolutePath.TrimEnd('/');
        var queryPairs = new List<string>();
        var rawQuery = uri.Query.TrimStart('?');
        if (!string.IsNullOrEmpty(rawQuery))
        {
            foreach (var part in rawQuery.Split('&', StringSplitOptions.RemoveEmptyEntries))
            {
                var eqIdx = part.IndexOf('=');
                var keyRaw = eqIdx >= 0 ? part[..eqIdx] : part;
                var valRaw = eqIdx >= 0 ? part[(eqIdx + 1)..] : string.Empty;
                var key = Uri.UnescapeDataString(keyRaw).ToLowerInvariant();
                if (string.IsNullOrEmpty(key) ||
                    key.StartsWith("utm_", StringComparison.Ordinal) ||
                    TrackingQueryParams.Contains(key))
                {
                    continue;
                }
                var val = Uri.UnescapeDataString(valRaw);
                queryPairs.Add($"{key}={val}");
            }
            queryPairs.Sort(StringComparer.Ordinal);
        }

        var queryPart = queryPairs.Count > 0 ? "?" + string.Join("&", queryPairs) : string.Empty;
        var portPart = uri.IsDefaultPort ? string.Empty : $":{uri.Port}";
        return ($"{host}{portPart}{path}{queryPart}", host, null);
    }

    private static string? TryExtractYouTubeVideoId(Uri uri, string normalizedHost)
    {
        var cleanHost = normalizedHost.StartsWith("m.") ? normalizedHost[2..] : normalizedHost;
        if (cleanHost == "youtu.be")
        {
            var seg = uri.AbsolutePath.Trim('/').Split('/', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault();
            return IsValidYouTubeId(seg) ? seg : null;
        }

        if (cleanHost is "youtube.com" or "youtube-nocookie.com")
        {
            foreach (var part in uri.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
            {
                var eqIdx = part.IndexOf('=');
                if (eqIdx > 0 && part[..eqIdx].Equals("v", StringComparison.OrdinalIgnoreCase))
                {
                    var v = Uri.UnescapeDataString(part[(eqIdx + 1)..]);
                    if (IsValidYouTubeId(v)) return v;
                }
            }

            var segments = uri.AbsolutePath.Trim('/').Split('/', StringSplitOptions.RemoveEmptyEntries);
            if (segments.Length >= 2 && segments[0].ToLowerInvariant() is "shorts" or "embed" or "live" or "v")
            {
                return IsValidYouTubeId(segments[1]) ? segments[1] : null;
            }
        }

        return null;
    }

    private static bool IsValidYouTubeId(string? id) =>
        !string.IsNullOrWhiteSpace(id) && id.Length == 11 && id.All(c => char.IsLetterOrDigit(c) || c == '-' || c == '_');

    public async Task<BulkActionResultDto> ExecuteBulkActionAsync(int userId, BulkLinkActionDto request, CancellationToken cancellationToken = default)
    {
        if (request.LinkIds == null || request.LinkIds.Count == 0)
        {
            return new BulkActionResultDto { SuccessCount = 0, FailedCount = 0, Message = "No links provided." };
        }

        var action = request.Action?.Trim().ToLowerInvariant() ?? "";
        var includeDeletedTarget = action == "restore" || action == "permanentdelete";

        var links = await _context.Links
            .Include(l => l.LinkTags)
                .ThenInclude(lt => lt.Tag)
            .Where(l => l.UserId == userId && request.LinkIds.Contains(l.Id) && (includeDeletedTarget || !l.IsDeleted))
            .ToListAsync(cancellationToken);

        int count = 0;

        switch (action)
        {
            case "delete":
                var deletedNow = DateTime.UtcNow;
                foreach (var link in links)
                {
                    link.IsDeleted = true;
                    link.DeletedAt = deletedNow;
                    link.UpdatedAt = deletedNow;
                    count++;
                }
                break;

            case "restore":
                var ownedCollectionIds = (await _context.Collections
                    .AsNoTracking()
                    .Where(c => c.UserId == userId)
                    .Select(c => c.Id)
                    .ToListAsync(cancellationToken))
                    .ToHashSet();

                foreach (var link in links.Where(l => l.IsDeleted))
                {
                    if (link.CollectionId.HasValue && !ownedCollectionIds.Contains(link.CollectionId.Value))
                    {
                        link.CollectionId = null;
                    }
                    link.IsDeleted = false;
                    link.DeletedAt = null;
                    link.UpdatedAt = DateTime.UtcNow;
                    count++;
                }
                break;

            case "permanentdelete":
                foreach (var link in links)
                {
                    if (link.LinkTags.Count > 0)
                    {
                        _context.LinkTags.RemoveRange(link.LinkTags);
                    }
                }
                _context.Links.RemoveRange(links);
                count = links.Count;
                break;

            case "move":
                int? validatedTargetCollectionId = null;
                if (request.TargetCollectionId.HasValue)
                {
                    if (request.TargetCollectionId.Value < 0)
                    {
                        throw new BadRequestException("Invalid target collection.");
                    }
                    if (request.TargetCollectionId.Value > 0)
                    {
                        await ValidateCollectionOwnershipAsync(userId, request.TargetCollectionId.Value, cancellationToken);
                        validatedTargetCollectionId = request.TargetCollectionId.Value;
                    }
                }
                foreach (var link in links)
                {
                    link.CollectionId = validatedTargetCollectionId;
                    link.UpdatedAt = DateTime.UtcNow;
                    count++;
                }
                break;

            case "favorite":
                foreach (var link in links)
                {
                    link.IsFavorite = true;
                    link.UpdatedAt = DateTime.UtcNow;
                    count++;
                }
                break;

            case "unfavorite":
                foreach (var link in links)
                {
                    link.IsFavorite = false;
                    link.UpdatedAt = DateTime.UtcNow;
                    count++;
                }
                break;

            case "readlater":
                foreach (var link in links)
                {
                    link.IsReadLater = true;
                    link.UpdatedAt = DateTime.UtcNow;
                    count++;
                }
                break;

            case "unreadlater":
                foreach (var link in links)
                {
                    link.IsReadLater = false;
                    link.UpdatedAt = DateTime.UtcNow;
                    count++;
                }
                break;

            case "archive":
                foreach (var link in links)
                {
                    link.IsArchived = true;
                    link.UpdatedAt = DateTime.UtcNow;
                    count++;
                }
                break;

            case "unarchive":
                foreach (var link in links)
                {
                    link.IsArchived = false;
                    link.UpdatedAt = DateTime.UtcNow;
                    count++;
                }
                break;

            case "addtag":
                if (!string.IsNullOrWhiteSpace(request.Tag))
                {
                    var tagName = request.Tag.Trim();
                    var tag = await _context.Tags
                        .FirstOrDefaultAsync(t => t.UserId == userId && t.Name.ToLower() == tagName.ToLower(), cancellationToken);

                    if (tag == null)
                    {
                        tag = new Tag { UserId = userId, Name = tagName };
                        _context.Tags.Add(tag);
                        await _context.SaveChangesAsync(cancellationToken);
                    }

                    foreach (var link in links)
                    {
                        if (!link.LinkTags.Any(lt => lt.TagId == tag.Id))
                        {
                            link.LinkTags.Add(new LinkTag { LinkItemId = link.Id, TagId = tag.Id });
                            link.UpdatedAt = DateTime.UtcNow;
                            count++;
                        }
                    }
                }
                break;

            case "removetag":
                if (!string.IsNullOrWhiteSpace(request.Tag))
                {
                    var tagLower = request.Tag.Trim().ToLower();
                    foreach (var link in links)
                    {
                        var matchingJoins = link.LinkTags
                            .Where(lt => lt.Tag != null && lt.Tag.Name.ToLower() == tagLower)
                            .ToList();
                        if (matchingJoins.Count > 0)
                        {
                            _context.LinkTags.RemoveRange(matchingJoins);
                            link.UpdatedAt = DateTime.UtcNow;
                            count++;
                        }
                    }
                }
                break;

            case "makepublic":
            case "public":
                foreach (var link in links)
                {
                    link.IsPublic = true;
                    link.UpdatedAt = DateTime.UtcNow;
                    count++;
                }
                break;

            case "makeprivate":
            case "private":
                foreach (var link in links)
                {
                    link.IsPublic = false;
                    link.UpdatedAt = DateTime.UtcNow;
                    count++;
                }
                break;

            default:
                return new BulkActionResultDto { SuccessCount = 0, FailedCount = links.Count, Message = $"Unknown action '{request.Action}'." };
        }

        await _context.SaveChangesAsync(cancellationToken);

        string actionDisplay = action switch
        {
            "makepublic" or "public" => $"made {count} link(s) public",
            "makeprivate" or "private" => $"made {count} link(s) private",
            "delete" => $"moved {count} link(s) to Trash",
            "restore" => $"restored {count} link(s) from Trash",
            "permanentdelete" => $"permanently deleted {count} link(s)",
            "move" => $"moved {count} link(s)",
            "favorite" => $"added {count} link(s) to favorites",
            "unfavorite" => $"removed {count} link(s) from favorites",
            "readlater" => $"added {count} link(s) to read later",
            "unreadlater" => $"removed {count} link(s) from read later",
            "archive" => $"archived {count} link(s)",
            "unarchive" => $"unarchived {count} link(s)",
            "addtag" => $"tagged {count} link(s)",
            "removetag" => $"removed tag from {count} link(s)",
            _ => $"applied '{request.Action}' to {count} link(s)"
        };

        return new BulkActionResultDto
        {
            SuccessCount = count,
            FailedCount = request.LinkIds.Count - count,
            Message = $"Successfully {actionDisplay}."
        };
    }

    public async Task<int> ImportBatchLinksAsync(int userId, List<CreateLinkDto> items, CancellationToken cancellationToken = default)
    {
        if (items == null || items.Count == 0) return 0;

        if (items.Any(i => i.CollectionId.HasValue && i.CollectionId.Value < 0))
        {
            throw new BadRequestException("Invalid target collection identifier.");
        }

        var requestedCollectionIds = items
            .Where(i => i.CollectionId.HasValue && i.CollectionId.Value > 0)
            .Select(i => i.CollectionId!.Value)
            .Distinct()
            .ToList();

        if (requestedCollectionIds.Count > 0)
        {
            var ownedCount = await _context.Collections
                .CountAsync(c => c.UserId == userId && requestedCollectionIds.Contains(c.Id), cancellationToken);

            if (ownedCount != requestedCollectionIds.Count)
            {
                throw new NotFoundException("Target collection not found.");
            }
        }

        var now = DateTime.UtcNow;

        // Batch-preload existing collections and create missing named collections in one round-trip
        var existingCollections = await _context.Collections
            .Where(c => c.UserId == userId)
            .ToListAsync(cancellationToken);

        var collectionsByName = new Dictionary<string, Collection>(StringComparer.OrdinalIgnoreCase);
        foreach (var existingCol in existingCollections)
        {
            collectionsByName.TryAdd(existingCol.Name.Trim(), existingCol);
        }

        var missingCollections = new List<Collection>();
        foreach (var item in items)
        {
            if (!IsHttpOrHttpsUrl(item.Url)) continue;
            if ((!item.CollectionId.HasValue || item.CollectionId.Value == 0) && !string.IsNullOrWhiteSpace(item.CollectionName))
            {
                var colName = item.CollectionName.Trim();
                if (!collectionsByName.ContainsKey(colName))
                {
                    var newCol = new Collection
                    {
                        UserId = userId,
                        Name = colName,
                        ShareSlug = Collection.GenerateShareSlug(),
                        CreatedAt = now,
                        UpdatedAt = now
                    };
                    collectionsByName[colName] = newCol;
                    missingCollections.Add(newCol);
                }
            }
        }

        if (missingCollections.Count > 0)
        {
            _context.Collections.AddRange(missingCollections);
            await _context.SaveChangesAsync(cancellationToken);
        }

        // Batch-preload existing tags and create missing tags in one round-trip
        var existingTags = await _context.Tags
            .Where(t => t.UserId == userId)
            .ToListAsync(cancellationToken);

        var tagsByName = new Dictionary<string, Tag>(StringComparer.OrdinalIgnoreCase);
        foreach (var existingTag in existingTags)
        {
            tagsByName.TryAdd(existingTag.Name.Trim(), existingTag);
        }

        var missingTags = new List<Tag>();
        foreach (var item in items)
        {
            if (!IsHttpOrHttpsUrl(item.Url) || item.CustomTags == null) continue;
            foreach (var rawTag in item.CustomTags)
            {
                if (string.IsNullOrWhiteSpace(rawTag)) continue;
                var tagName = rawTag.Trim();
                if (!tagsByName.ContainsKey(tagName))
                {
                    var newTag = new Tag { UserId = userId, Name = tagName };
                    tagsByName[tagName] = newTag;
                    missingTags.Add(newTag);
                }
            }
        }

        if (missingTags.Count > 0)
        {
            _context.Tags.AddRange(missingTags);
            await _context.SaveChangesAsync(cancellationToken);
        }

        var linksToInsert = new List<LinkItem>();
        foreach (var item in items)
        {
            if (!IsHttpOrHttpsUrl(item.Url)) continue;
            var normalizedUrl = item.Url.Trim();

            int? colId = item.CollectionId.HasValue && item.CollectionId.Value > 0 ? item.CollectionId.Value : null;
            if (!colId.HasValue && !string.IsNullOrWhiteSpace(item.CollectionName))
            {
                colId = collectionsByName[item.CollectionName.Trim()].Id;
            }

            var domain = ExtractDomain(normalizedUrl);
            var title = !string.IsNullOrWhiteSpace(item.Title) ? item.Title.Trim() : GetFallbackTitle(normalizedUrl, domain);
            var sanitizedThumb = item.ThumbnailUrl != null && IsHttpOrHttpsUrl(item.ThumbnailUrl)
                ? item.ThumbnailUrl.Trim()
                : (item.ThumbnailUrl == string.Empty ? string.Empty : null);

            var safety = _metadataService.EvaluateUrlSafety(normalizedUrl);
            var link = new LinkItem
            {
                UserId = userId,
                CollectionId = colId,
                Url = normalizedUrl,
                CanonicalUrlHash = ComputeCanonicalUrlHash(normalizedUrl),
                SafetyStatus = safety.Status,
                SafetyNotes = safety.Notes,
                Title = title,
                Domain = domain,
                Notes = item.Notes?.Trim() ?? string.Empty,
                ThumbnailUrl = sanitizedThumb,
                IsPublic = item.IsPublic ?? false,
                IsFavorite = item.IsFavorite,
                IsReadLater = item.IsReadLater,
                IsArchived = item.IsArchived,
                Rating = Math.Clamp(item.Rating, 0, 5),
                Review = item.Review?.Trim() ?? string.Empty,
                Watched = item.Watched,
                WatchCount = Math.Max(0, item.WatchCount),
                RewatchWorthy = item.RewatchWorthy || item.Rating >= 4,
                CreatedAt = now,
                UpdatedAt = now
            };

            if (item.CustomTags != null && item.CustomTags.Count > 0)
            {
                var attachedTagIds = new HashSet<int>();
                foreach (var rawTag in item.CustomTags)
                {
                    if (string.IsNullOrWhiteSpace(rawTag)) continue;
                    var tag = tagsByName[rawTag.Trim()];
                    if (attachedTagIds.Add(tag.Id))
                    {
                        link.LinkTags.Add(new LinkTag { LinkItem = link, TagId = tag.Id });
                    }
                }
            }

            linksToInsert.Add(link);
        }

        if (linksToInsert.Count > 0)
        {
            _context.Links.AddRange(linksToInsert);
            await _context.SaveChangesAsync(cancellationToken);
        }

        return linksToInsert.Count;
    }

    public async Task<PublicCollectionDto> GetPublicCollectionAsync(string shareSlug, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(shareSlug) || shareSlug.Trim().Length > 64)
        {
            throw new NotFoundException("Collection not found or not available.");
        }

        var normalizedSlug = shareSlug.Trim();
        var col = await _context.Collections
            .AsNoTracking()
            .Where(c => c.ShareSlug == normalizedSlug && c.IsPublic)
            .Select(c => new
            {
                c.Id,
                c.UserId,
                c.Name,
                c.Description,
                c.ShareSlug,
                c.CreatedAt,
                AuthorName = c.User != null ? (c.User.Name ?? c.User.Username) : null
            })
            .FirstOrDefaultAsync(cancellationToken);

        if (col == null)
        {
            throw new NotFoundException("Collection not found or not available.");
        }

        var links = await _context.Links
            .AsNoTracking()
            .Include(l => l.LinkTags)
                .ThenInclude(lt => lt.Tag)
            .Where(l => l.CollectionId == col.Id && !l.IsDeleted && l.IsPublic && !l.IsArchived && l.UserId == col.UserId)
            .OrderByDescending(l => l.CreatedAt)
            .ToListAsync(cancellationToken);

        var publicLinks = links
            .Where(l => IsHttpOrHttpsUrl(l.Url))
            .Select(l => MapToDto(l, col.Name))
            .ToList();

        return new PublicCollectionDto
        {
            ShareSlug = col.ShareSlug ?? normalizedSlug,
            Name = col.Name,
            Description = col.Description,
            AuthorName = col.AuthorName ?? "LinkCollect Curator",
            CreatedAt = col.CreatedAt,
            LinksCount = publicLinks.Count,
            Links = publicLinks
        };
    }

    public async Task<List<TagSummaryDto>> GetUserTagsAsync(int userId, CancellationToken cancellationToken = default)
    {
        var tags = await _context.Tags
            .AsNoTracking()
            .Where(t => t.UserId == userId)
            .Select(t => new
            {
                t.Name,
                Count = t.LinkTags.Count(lt => lt.LinkItem != null && !lt.LinkItem.IsDeleted && !lt.LinkItem.IsArchived)
            })
            .ToListAsync(cancellationToken);

        return tags
            .GroupBy(t => t.Name.Trim(), StringComparer.OrdinalIgnoreCase)
            .Select(g => new TagSummaryDto
            {
                Name = g.First().Name,
                Count = g.Sum(x => x.Count)
            })
            .OrderByDescending(t => t.Count)
            .ThenBy(t => t.Name)
            .ToList();
    }

    public async Task<TagRenameResultDto> RenameOrMergeTagAsync(int userId, RenameOrMergeTagDto request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.SourceTag) || string.IsNullOrWhiteSpace(request.TargetTag))
        {
            throw new BadRequestException("Source and target tag names are required.");
        }

        var sourceName = request.SourceTag.Trim().TrimStart('#');
        var targetName = request.TargetTag.Trim().TrimStart('#');

        if (string.IsNullOrWhiteSpace(sourceName) || string.IsNullOrWhiteSpace(targetName))
        {
            throw new BadRequestException("Tag name cannot be empty.");
        }
        if (targetName.Length > 100)
        {
            throw new BadRequestException("Tag name must be 100 characters or fewer.");
        }

        var sourceLower = sourceName.ToLower();
        var targetLower = targetName.ToLower();

        var sourceTags = await _context.Tags
            .Where(t => t.UserId == userId && t.Name.ToLower() == sourceLower)
            .ToListAsync(cancellationToken);

        if (sourceTags.Count == 0)
        {
            throw new NotFoundException($"Tag '{sourceName}' not found.");
        }

        if (string.Equals(sourceName, targetName, StringComparison.Ordinal))
        {
            return new TagRenameResultDto
            {
                SourceTag = sourceName,
                TargetTag = targetName,
                MergedIntoExisting = false,
                AffectedLinksCount = 0
            };
        }

        var sourceIds = sourceTags.Select(t => t.Id).ToHashSet();

        // Check if a different tag already uses targetLower (merge scenario)
        var existingTargetTag = sourceLower != targetLower
            ? await _context.Tags.FirstOrDefaultAsync(
                t => t.UserId == userId && t.Name.ToLower() == targetLower && !sourceIds.Contains(t.Id),
                cancellationToken)
            : null;

        if (existingTargetTag != null)
        {
            var existingTargetLinkIds = (await _context.LinkTags
                .Where(lt => lt.TagId == existingTargetTag.Id)
                .Select(lt => lt.LinkItemId)
                .ToListAsync(cancellationToken))
                .ToHashSet();

            var sourceJoins = await _context.LinkTags
                .Where(lt => sourceIds.Contains(lt.TagId))
                .ToListAsync(cancellationToken);

            var affectedLinks = new HashSet<int>();
            foreach (var join in sourceJoins)
            {
                _context.LinkTags.Remove(join);
                if (existingTargetLinkIds.Add(join.LinkItemId))
                {
                    _context.LinkTags.Add(new LinkTag
                    {
                        LinkItemId = join.LinkItemId,
                        TagId = existingTargetTag.Id
                    });
                }
                affectedLinks.Add(join.LinkItemId);
            }

            _context.Tags.RemoveRange(sourceTags);
            await _context.SaveChangesAsync(cancellationToken);

            return new TagRenameResultDto
            {
                SourceTag = sourceName,
                TargetTag = existingTargetTag.Name,
                MergedIntoExisting = true,
                AffectedLinksCount = affectedLinks.Count
            };
        }

        // Rename primary tag cleanly and fold any legacy duplicate-cased Tag rows into it
        var primaryTag = sourceTags[0];
        primaryTag.Name = targetName;

        var primaryLinkIds = (await _context.LinkTags
            .Where(lt => lt.TagId == primaryTag.Id)
            .Select(lt => lt.LinkItemId)
            .ToListAsync(cancellationToken))
            .ToHashSet();

        var affectedRenameLinks = new HashSet<int>(primaryLinkIds);
        if (sourceTags.Count > 1)
        {
            var duplicateIds = sourceTags.Skip(1).Select(t => t.Id).ToList();
            var dupJoins = await _context.LinkTags
                .Where(lt => duplicateIds.Contains(lt.TagId))
                .ToListAsync(cancellationToken);

            foreach (var join in dupJoins)
            {
                _context.LinkTags.Remove(join);
                if (primaryLinkIds.Add(join.LinkItemId))
                {
                    _context.LinkTags.Add(new LinkTag
                    {
                        LinkItemId = join.LinkItemId,
                        TagId = primaryTag.Id
                    });
                }
                affectedRenameLinks.Add(join.LinkItemId);
            }

            _context.Tags.RemoveRange(sourceTags.Skip(1));
        }

        await _context.SaveChangesAsync(cancellationToken);

        return new TagRenameResultDto
        {
            SourceTag = sourceName,
            TargetTag = primaryTag.Name,
            MergedIntoExisting = false,
            AffectedLinksCount = affectedRenameLinks.Count
        };
    }

    public async Task<TagDeleteResultDto> DeleteTagAsync(int userId, string tagName, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(tagName))
        {
            throw new BadRequestException("Tag name is required.");
        }

        var normalized = tagName.Trim().TrimStart('#');
        var lower = normalized.ToLower();

        var matchingTags = await _context.Tags
            .Where(t => t.UserId == userId && t.Name.ToLower() == lower)
            .ToListAsync(cancellationToken);

        if (matchingTags.Count == 0)
        {
            throw new NotFoundException($"Tag '{normalized}' not found.");
        }

        var tagIds = matchingTags.Select(t => t.Id).ToList();
        var joins = await _context.LinkTags
            .Where(lt => tagIds.Contains(lt.TagId))
            .ToListAsync(cancellationToken);

        var affectedLinksCount = joins.Select(j => j.LinkItemId).Distinct().Count();
        if (joins.Count > 0)
        {
            _context.LinkTags.RemoveRange(joins);
        }

        _context.Tags.RemoveRange(matchingTags);
        await _context.SaveChangesAsync(cancellationToken);

        return new TagDeleteResultDto
        {
            TagName = normalized,
            RemovedLinksCount = affectedLinksCount
        };
    }

    private async Task<Collection> GetOrCreateCollectionByNameAsync(int userId, string rawName, CancellationToken cancellationToken)
    {
        var colName = rawName.Trim();
        var col = await _context.Collections
            .FirstOrDefaultAsync(c => c.UserId == userId && c.Name.ToLower() == colName.ToLower(), cancellationToken);

        if (col != null)
        {
            return col;
        }

        var now = DateTime.UtcNow;
        col = new Collection
        {
            UserId = userId,
            Name = colName,
            ShareSlug = Collection.GenerateShareSlug(),
            CreatedAt = now,
            UpdatedAt = now
        };
        _context.Collections.Add(col);
        await _context.SaveChangesAsync(cancellationToken);
        return col;
    }

    private async Task ValidateCollectionOwnershipAsync(int userId, int collectionId, CancellationToken cancellationToken)
    {
        var ownsCollection = await _context.Collections
            .AsNoTracking()
            .AnyAsync(c => c.Id == collectionId && c.UserId == userId, cancellationToken);

        if (!ownsCollection)
        {
            throw new NotFoundException("Collection not found.");
        }
    }

    private static string NormalizeAndValidateHttpUrl(string? rawUrl, string fieldName)
    {
        if (string.IsNullOrWhiteSpace(rawUrl))
        {
            throw new BadRequestException($"{fieldName} is required.");
        }

        var trimmed = rawUrl.Trim();
        if (!IsHttpOrHttpsUrl(trimmed))
        {
            throw new BadRequestException($"{fieldName} must be a valid http or https URL.");
        }

        return trimmed;
    }

    private static string SanitizeOptionalThumbnailUrl(string rawThumbnail)
    {
        var trimmed = rawThumbnail.Trim();
        if (trimmed.Length == 0)
        {
            return string.Empty;
        }

        if (!IsHttpOrHttpsUrl(trimmed))
        {
            throw new BadRequestException("Thumbnail URL must use http or https.");
        }

        return trimmed;
    }

    private static bool IsHttpOrHttpsUrl(string? rawUrl)
    {
        if (string.IsNullOrWhiteSpace(rawUrl)) return false;
        return Uri.TryCreate(rawUrl.Trim(), UriKind.Absolute, out var uri)
            && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps)
            && !string.IsNullOrWhiteSpace(uri.Host);
    }

    private async Task AttachTagsAsync(int userId, LinkItem linkItem, IEnumerable<string> tagNames, CancellationToken cancellationToken)
    {
        foreach (var rawTag in tagNames)
        {
            if (string.IsNullOrWhiteSpace(rawTag)) continue;
            var tagName = rawTag.Trim();

            var tag = await _context.Tags
                .FirstOrDefaultAsync(t => t.UserId == userId && t.Name.ToLower() == tagName.ToLower(), cancellationToken);

            if (tag == null)
            {
                tag = new Tag
                {
                    UserId = userId,
                    Name = tagName
                };
                _context.Tags.Add(tag);
                await _context.SaveChangesAsync(cancellationToken);
            }

            linkItem.LinkTags.Add(new LinkTag
            {
                LinkItemId = linkItem.Id,
                TagId = tag.Id
            });
        }
    }

    private static LinkDto MapToDto(LinkItem l) => MapToDto(l, l.Collection?.Name);

    private static LinkDto MapToDto(LinkItem l, string? collectionName)
    {
        return new LinkDto
        {
            Id = l.Id,
            Url = l.Url,
            CollectionId = l.CollectionId,
            CollectionName = collectionName ?? string.Empty,
            Title = l.Title,
            Domain = l.Domain,
            Notes = l.Notes,
            ThumbnailUrl = l.ThumbnailUrl,
            IsPublic = l.IsPublic,
            CustomTags = l.LinkTags.Where(lt => lt.Tag != null).Select(lt => lt.Tag!.Name).ToList(),
            IsFavorite = l.IsFavorite,
            IsReadLater = l.IsReadLater,
            IsArchived = l.IsArchived,
            IsDeleted = l.IsDeleted,
            DeletedAt = l.DeletedAt,
            CanonicalUrlHash = l.CanonicalUrlHash,
            Summary = l.Summary,
            KeyTopics = DeserializeKeyTopics(l.KeyTopicsJson),
            SummarizedAt = l.SummarizedAt,
            IsAlive = l.IsAlive,
            LastHttpStatus = l.LastHttpStatus,
            LastCheckedAt = l.LastCheckedAt,
            SafetyStatus = l.SafetyStatus,
            SafetyNotes = l.SafetyNotes,
            Rating = l.Rating,
            Review = l.Review,
            Watched = l.Watched,
            WatchCount = l.WatchCount,
            RewatchWorthy = l.RewatchWorthy,
            CreatedAt = l.CreatedAt,
            UpdatedAt = l.UpdatedAt
        };
    }

    private static string ExtractDomain(string url)
    {
        try
        {
            var uri = new Uri(url);
            return uri.Host.Replace("www.", "");
        }
        catch
        {
            return "link";
        }
    }

    private static string GetFallbackTitle(string url, string domain)
    {
        try
        {
            var uri = new Uri(url);
            var lastSegment = uri.Segments.LastOrDefault()?.Trim('/');
            if (!string.IsNullOrWhiteSpace(lastSegment) && lastSegment.Length > 2)
            {
                // Clean slug into title
                var cleaned = lastSegment.Replace("-", " ").Replace("_", " ");
                if (cleaned.EndsWith(".html", StringComparison.OrdinalIgnoreCase))
                {
                    cleaned = cleaned.Substring(0, cleaned.Length - 5);
                }
                if (cleaned.Length > 60) cleaned = cleaned.Substring(0, 60) + "...";
                return char.ToUpper(cleaned[0]) + cleaned.Substring(1);
            }
        }
        catch { }

        return $"{domain} resource";
    }

    private async Task<string?> TryScrapeThumbnailAsync(string url, CancellationToken cancellationToken)
    {
        try
        {
            using var scrapeCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            scrapeCts.CancelAfter(TimeSpan.FromMilliseconds(2500));
            var meta = await _metadataService.ScrapeMetadataAsync(url, scrapeCts.Token);
            return string.IsNullOrWhiteSpace(meta?.Image) ? string.Empty : meta.Image.Trim();
        }
        catch
        {
            return null;
        }
    }

    public static string? ComputeCanonicalUrlHash(string rawUrl)
    {
        var key = CanonicalizeUrlForDuplicateCheck(rawUrl).Key;
        if (string.IsNullOrWhiteSpace(key)) return null;
        var hashBytes = SHA256.HashData(Encoding.UTF8.GetBytes(key));
        return Convert.ToHexString(hashBytes).ToLowerInvariant();
    }

    private static List<string> DeserializeKeyTopics(string? keyTopicsJson)
    {
        if (string.IsNullOrWhiteSpace(keyTopicsJson)) return new List<string>();
        try
        {
            return JsonSerializer.Deserialize<List<string>>(keyTopicsJson) ?? new List<string>();
        }
        catch
        {
            return new List<string>();
        }
    }

    public async Task RecordLinkStatusAsync(int userId, LinkStatusDto status, CancellationToken cancellationToken = default)
    {
        if (status == null || status.LinkId <= 0) return;

        var link = await _context.Links
            .FirstOrDefaultAsync(l => l.Id == status.LinkId && l.UserId == userId && !l.IsDeleted, cancellationToken);
        if (link == null) return;

        link.IsAlive = status.IsAlive;
        link.LastHttpStatus = status.StatusCode;
        link.LastCheckedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync(cancellationToken);
    }

    public async Task<LinkSummaryDto> SummarizeLinkAsync(int userId, int linkId, bool forceRefresh = false, CancellationToken cancellationToken = default)
    {
        var link = await _context.Links
            .FirstOrDefaultAsync(l => l.Id == linkId && l.UserId == userId && !l.IsDeleted, cancellationToken);

        if (link == null)
        {
            throw new NotFoundException("Link not found.");
        }

        if (!forceRefresh && !string.IsNullOrWhiteSpace(link.Summary) && link.SummarizedAt.HasValue)
        {
            var topics = DeserializeKeyTopics(link.KeyTopicsJson);
            return new LinkSummaryDto
            {
                LinkId = link.Id,
                Url = link.Url,
                Summary = link.Summary,
                KeyTopics = topics,
                ReadingMinutes = Math.Max(1, topics.Count),
                SummarizedAt = link.SummarizedAt.Value,
                FromCache = true
            };
        }

        var generated = await _metadataService.SummarizeUrlAsync(link.Url, link.Id, link.Title, link.Notes, cancellationToken);
        link.Summary = generated.Summary;
        link.KeyTopicsJson = JsonSerializer.Serialize(generated.KeyTopics);
        link.SummarizedAt = generated.SummarizedAt;
        link.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync(cancellationToken);

        return generated;
    }

    public async Task<HealthScanResultDto> RunHealthScanAsync(int userId, int? collectionId = null, int maxLinks = 25, CancellationToken cancellationToken = default)
    {
        var safeLimit = Math.Clamp(maxLinks, 1, 50);
        var query = _context.Links
            .Where(l => l.UserId == userId && !l.IsDeleted && !l.IsArchived);

        if (collectionId.HasValue && collectionId.Value > 0)
        {
            query = query.Where(l => l.CollectionId == collectionId.Value);
        }

        var targets = await query
            .OrderBy(l => l.LastCheckedAt ?? DateTime.MinValue)
            .ThenByDescending(l => l.CreatedAt)
            .Take(safeLimit)
            .ToListAsync(cancellationToken);

        if (targets.Count == 0)
        {
            return new HealthScanResultDto();
        }

        var results = new List<LinkStatusDto>(targets.Count);
        using var gate = new SemaphoreSlim(4, 4);
        var now = DateTime.UtcNow;

        var tasks = targets.Select(async link =>
        {
            await gate.WaitAsync(cancellationToken);
            try
            {
                LinkStatusDto status;
                try
                {
                    status = await _metadataService.CheckLinkStatusAsync(link.Url, link.Id, cancellationToken);
                }
                catch
                {
                    status = new LinkStatusDto
                    {
                        LinkId = link.Id,
                        Url = link.Url,
                        StatusCode = 0,
                        IsAlive = false,
                        ResponseTimeMs = 0,
                        StatusText = "Blocked/Invalid"
                    };
                }

                var safety = _metadataService.EvaluateUrlSafety(link.Url);
                return (Link: link, Status: status, Safety: safety);
            }
            finally
            {
                gate.Release();
            }
        }).ToList();

        var checkedItems = await Task.WhenAll(tasks);

        foreach (var entry in checkedItems)
        {
            entry.Link.IsAlive = entry.Status.IsAlive;
            entry.Link.LastHttpStatus = entry.Status.StatusCode;
            entry.Link.LastCheckedAt = now;
            entry.Link.SafetyStatus = entry.Safety.Status;
            entry.Link.SafetyNotes = entry.Safety.Notes;
            results.Add(entry.Status);
        }

        await _context.SaveChangesAsync(cancellationToken);

        return new HealthScanResultDto
        {
            CheckedCount = results.Count,
            AliveCount = results.Count(r => r.IsAlive),
            BrokenCount = results.Count(r => !r.IsAlive),
            Results = results
        };
    }

    private static readonly Dictionary<string, string[]> SemanticSynonyms = new(StringComparer.OrdinalIgnoreCase)
    {
        ["js"] = ["javascript", "node", "ecmascript", "react", "frontend"],
        ["javascript"] = ["js", "es6", "react", "frontend", "web"],
        ["ts"] = ["typescript", "type"],
        ["typescript"] = ["ts", "javascript"],
        ["ml"] = ["machine learning", "ai", "neural", "model"],
        ["ai"] = ["artificial intelligence", "llm", "machine learning", "ml", "gpt"],
        ["css"] = ["tailwind", "styling", "design", "ui"],
        ["ui"] = ["ux", "design", "figma", "css", "interface"],
        ["doc"] = ["documentation", "docs", "guide", "reference", "tutorial"],
        ["docs"] = ["documentation", "guide", "manual", "reference"],
        ["vid"] = ["video", "youtube", "watch", "stream", "shorts"],
        ["video"] = ["youtube", "shorts", "watch", "stream", "vimeo"],
        ["py"] = ["python", "django", "fastapi"],
        ["db"] = ["database", "sql", "mysql", "postgres", "efcore"],
        ["auth"] = ["authentication", "jwt", "oauth", "security", "login"]
    };

    public async Task<List<SemanticSearchHitDto>> SemanticSearchAsync(int userId, string query, int limit = 24, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(query))
        {
            return new List<SemanticSearchHitDto>();
        }

        var safeLimit = Math.Clamp(limit, 1, 50);
        var normalizedQuery = query.Trim().ToLowerInvariant();
        var baseTokens = Regex.Matches(normalizedQuery, @"[a-z0-9+#._-]{2,}")
            .Select(m => m.Value)
            .Distinct()
            .ToList();

        var wantUnread = normalizedQuery.Contains("unread") || normalizedQuery.Contains("unwatched");
        var wantFavorite = normalizedQuery.Contains("favorite") || normalizedQuery.Contains("starred");
        var wantVideo = normalizedQuery.Contains("video") || normalizedQuery.Contains("youtube");
        var wantTopRated = normalizedQuery.Contains("top") || normalizedQuery.Contains("best") || normalizedQuery.Contains("4+") || normalizedQuery.Contains("5 star");

        var intentNoise = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "find", "show", "links", "bookmark", "bookmarks", "with", "about", "that", "from", "saved",
            "unread", "unwatched", "favorite", "favorites", "starred", "best", "top"
        };

        var queryTerms = baseTokens.Where(t => !intentNoise.Contains(t)).ToList();
        var expandedTerms = new Dictionary<string, double>(StringComparer.OrdinalIgnoreCase);

        foreach (var term in queryTerms)
        {
            expandedTerms[term] = 1.0;
            if (SemanticSynonyms.TryGetValue(term, out var syns))
            {
                foreach (var syn in syns)
                {
                    expandedTerms.TryAdd(syn, 0.65);
                }
            }
        }

        var links = await _context.Links
            .AsNoTracking()
            .Include(l => l.Collection)
            .Include(l => l.LinkTags).ThenInclude(lt => lt.Tag)
            .Where(l => l.UserId == userId && !l.IsDeleted && !l.IsArchived)
            .ToListAsync(cancellationToken);

        var hits = new List<SemanticSearchHitDto>();
        foreach (var link in links)
        {
            if (wantUnread && link.Watched) continue;
            if (wantFavorite && !link.IsFavorite) continue;

            var domain = link.Domain ?? string.Empty;
            var isVideoLink = domain.Contains("youtube", StringComparison.OrdinalIgnoreCase) ||
                              domain.Contains("youtu.be", StringComparison.OrdinalIgnoreCase) ||
                              domain.Contains("vimeo", StringComparison.OrdinalIgnoreCase);
            if (wantVideo && !isVideoLink) continue;
            if (wantTopRated && link.Rating < 4) continue;

            double score = 0;
            var signals = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            var titleLower = (link.Title ?? string.Empty).ToLowerInvariant();
            var domainLower = (link.Domain ?? string.Empty).ToLowerInvariant();
            var notesLower = (link.Notes ?? string.Empty).ToLowerInvariant();
            var summaryLower = (link.Summary ?? string.Empty).ToLowerInvariant();
            var reviewLower = (link.Review ?? string.Empty).ToLowerInvariant();
            var urlLower = (link.Url ?? string.Empty).ToLowerInvariant();
            var tagsList = link.LinkTags.Where(lt => lt.Tag != null).Select(lt => lt.Tag!.Name.ToLowerInvariant()).ToList();
            var tagsJoined = string.Join(" ", tagsList);

            if (expandedTerms.Count == 0 && (wantUnread || wantFavorite || wantVideo || wantTopRated))
            {
                score += 2.0;
                signals.Add("intent filter");
            }

            foreach (var (term, weight) in expandedTerms)
            {
                if (titleLower.Contains(term, StringComparison.Ordinal))
                {
                    score += 3.0 * weight;
                    signals.Add($"title:{term}");
                }
                if (tagsJoined.Contains(term, StringComparison.Ordinal))
                {
                    score += 2.6 * weight;
                    signals.Add($"tag:{term}");
                }
                if (domainLower.Contains(term, StringComparison.Ordinal))
                {
                    score += 2.0 * weight;
                    signals.Add($"domain:{term}");
                }
                if (summaryLower.Contains(term, StringComparison.Ordinal))
                {
                    score += 1.8 * weight;
                    signals.Add($"summary:{term}");
                }
                if (notesLower.Contains(term, StringComparison.Ordinal))
                {
                    score += 1.5 * weight;
                    signals.Add($"notes:{term}");
                }
                if (reviewLower.Contains(term, StringComparison.Ordinal))
                {
                    score += 1.2 * weight;
                    signals.Add($"review:{term}");
                }
                if (urlLower.Contains(term, StringComparison.Ordinal))
                {
                    score += 1.0 * weight;
                    signals.Add($"url:{term}");
                }
            }

            if (score <= 0) continue;

            // Quality & intent affinity boost
            score += (link.Rating * 0.15) + (link.IsFavorite ? 0.25 : 0) + (wantTopRated && link.Rating >= 4 ? 1.0 : 0);

            hits.Add(new SemanticSearchHitDto
            {
                Link = MapToDto(link),
                Score = Math.Round(score, 2),
                MatchedSignals = signals.Take(5).ToList()
            });
        }

        return hits
            .OrderByDescending(h => h.Score)
            .ThenByDescending(h => h.Link.CreatedAt)
            .Take(safeLimit)
            .ToList();
    }
}
