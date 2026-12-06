using Microsoft.EntityFrameworkCore;
using LinkCollect.Application.Common.Exceptions;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Application.DTOs.Links;
using LinkCollect.Application.Services;
using LinkCollect.Domain.Entities;
using LinkCollect.Infrastructure.Data;

namespace LinkCollect.UnitTests;

public class StubMetadataService : IMetadataService
{
    public Task<UrlMetadataDto> ScrapeMetadataAsync(string url, CancellationToken cancellationToken = default)
        => Task.FromResult(new UrlMetadataDto { Url = url, Domain = "example.com", Title = "Stub Title" });

    public Task<LinkStatusDto> CheckLinkStatusAsync(string url, int linkId = 0, CancellationToken cancellationToken = default)
        => Task.FromResult(new LinkStatusDto { LinkId = linkId, Url = url, StatusCode = 200, IsAlive = true, StatusText = "Active" });

    public UrlSafetyDto EvaluateUrlSafety(string url) => new MetadataService().EvaluateUrlSafety(url);

    public Task<LinkSummaryDto> SummarizeUrlAsync(string url, int linkId = 0, string? fallbackTitle = null, string? fallbackNotes = null, CancellationToken cancellationToken = default)
        => Task.FromResult(new LinkSummaryDto
        {
            LinkId = linkId,
            Url = url,
            Summary = $"• Summary for {fallbackTitle ?? url}",
            KeyTopics = ["architecture", "guide"],
            ReadingMinutes = 2,
            SummarizedAt = DateTime.UtcNow,
            FromCache = false
        });
}

public class LinkServiceTests
{
    private static ApplicationDbContext CreateDbContext(string dbName)
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(databaseName: dbName)
            .Options;
        return new ApplicationDbContext(options);
    }

    [Fact]
    public async Task CreateLinkAsync_OtherUsersCollectionId_ThrowsNotFoundException()
    {
        using var context = CreateDbContext(nameof(CreateLinkAsync_OtherUsersCollectionId_ThrowsNotFoundException));
        context.Users.AddRange(
            new User { Id = 1, Email = "u1@example.com", Username = "u1", Name = "U1", PasswordHash = "h" },
            new User { Id = 2, Email = "u2@example.com", Username = "u2", Name = "U2", PasswordHash = "h" }
        );
        context.Collections.Add(new Collection { Id = 55, UserId = 2, Name = "Private Vault", ShareSlug = "vault-55" });
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());

        await Assert.ThrowsAsync<NotFoundException>(() => service.CreateLinkAsync(1, new CreateLinkDto
        {
            Url = "https://example.com/resource",
            Title = "Attempted IDOR",
            CollectionId = 55
        }));
    }

    [Theory]
    [InlineData("javascript:alert(1)")]
    [InlineData("data:text/html,<script>alert(1)</script>")]
    [InlineData("file:///etc/passwd")]
    public async Task CreateLinkAsync_UnsafeScheme_ThrowsBadRequestException(string unsafeUrl)
    {
        using var context = CreateDbContext($"{nameof(CreateLinkAsync_UnsafeScheme_ThrowsBadRequestException)}_{unsafeUrl.GetHashCode()}");
        var service = new LinkService(context, new StubMetadataService());

        await Assert.ThrowsAsync<BadRequestException>(() => service.CreateLinkAsync(1, new CreateLinkDto
        {
            Url = unsafeUrl,
            Title = "XSS"
        }));
    }

    [Fact]
    public async Task UpdateLinkAsync_OtherUsersCollectionId_ThrowsNotFoundException()
    {
        using var context = CreateDbContext(nameof(UpdateLinkAsync_OtherUsersCollectionId_ThrowsNotFoundException));
        context.Collections.Add(new Collection { Id = 77, UserId = 2, Name = "User 2 Folder", ShareSlug = "u2-77" });
        context.Links.Add(new LinkItem { Id = 10, UserId = 1, Url = "https://example.com", Title = "Mine", Domain = "example.com" });
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());

        await Assert.ThrowsAsync<NotFoundException>(() => service.UpdateLinkAsync(1, 10, new UpdateLinkDto
        {
            CollectionId = 77
        }));
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(6)]
    [InlineData(99)]
    public async Task RateLinkAsync_OutOfRange_ThrowsBadRequestException(int invalidRating)
    {
        using var context = CreateDbContext($"{nameof(RateLinkAsync_OutOfRange_ThrowsBadRequestException)}_{invalidRating}");
        context.Links.Add(new LinkItem { Id = 1, UserId = 1, Url = "https://example.com", Title = "Test", Domain = "example.com" });
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());

        await Assert.ThrowsAsync<BadRequestException>(() => service.RateLinkAsync(1, 1, invalidRating));
    }

    [Fact]
    public async Task GetPublicCollectionAsync_PrivateCollection_ThrowsNotFoundException()
    {
        using var context = CreateDbContext(nameof(GetPublicCollectionAsync_PrivateCollection_ThrowsNotFoundException));
        context.Collections.Add(new Collection
        {
            Id = 5,
            UserId = 1,
            Name = "Secret Desk",
            IsPublic = false,
            ShareSlug = "secret-slug-123"
        });
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());

        await Assert.ThrowsAsync<NotFoundException>(() => service.GetPublicCollectionAsync("secret-slug-123"));
    }

    [Fact]
    public async Task GetPublicCollectionAsync_PublicCollectionBySlug_ExcludesPrivateAndArchivedLinks()
    {
        using var context = CreateDbContext(nameof(GetPublicCollectionAsync_PublicCollectionBySlug_ExcludesPrivateAndArchivedLinks));
        context.Users.Add(new User { Id = 1, Email = "owner@example.com", Username = "owner", Name = "Curator Owner", PasswordHash = "h" });
        context.Collections.Add(new Collection
        {
            Id = 9,
            UserId = 1,
            Name = "Public Showcase",
            Description = "Curated links",
            IsPublic = true,
            ShareSlug = "public-showcase-abc"
        });
        context.Links.AddRange(
            new LinkItem { Id = 1, UserId = 1, CollectionId = 9, Url = "https://example.com/public", Title = "Public One", Domain = "example.com", IsPublic = true, IsArchived = false },
            new LinkItem { Id = 2, UserId = 1, CollectionId = 9, Url = "https://example.com/private", Title = "Private Hidden", Domain = "example.com", IsPublic = false, IsArchived = false },
            new LinkItem { Id = 3, UserId = 1, CollectionId = 9, Url = "https://example.com/archived", Title = "Archived Hidden", Domain = "example.com", IsPublic = true, IsArchived = true }
        );
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());
        var result = await service.GetPublicCollectionAsync("public-showcase-abc");

        Assert.Equal("Public Showcase", result.Name);
        Assert.Equal("Curator Owner", result.AuthorName);
        Assert.Single(result.Links);
        Assert.Equal("Public One", result.Links[0].Title);
    }

    [Fact]
    public async Task ExecuteBulkActionAsync_MoveToOtherUsersCollection_ThrowsNotFoundException()
    {
        using var context = CreateDbContext(nameof(ExecuteBulkActionAsync_MoveToOtherUsersCollection_ThrowsNotFoundException));
        context.Collections.Add(new Collection { Id = 88, UserId = 2, Name = "Stranger Folder", ShareSlug = "stranger-88" });
        context.Links.Add(new LinkItem { Id = 11, UserId = 1, Url = "https://example.com/1", Title = "One", Domain = "example.com" });
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());

        await Assert.ThrowsAsync<NotFoundException>(() => service.ExecuteBulkActionAsync(1, new BulkLinkActionDto
        {
            LinkIds = [11],
            Action = "move",
            TargetCollectionId = 88
        }));
    }

    [Fact]
    public async Task ImportBatchLinksAsync_OtherUsersCollection_ThrowsNotFoundException()
    {
        using var context = CreateDbContext(nameof(ImportBatchLinksAsync_OtherUsersCollection_ThrowsNotFoundException));
        context.Collections.Add(new Collection { Id = 99, UserId = 2, Name = "Stranger Target", ShareSlug = "stranger-99" });
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());

        await Assert.ThrowsAsync<NotFoundException>(() => service.ImportBatchLinksAsync(1, new List<CreateLinkDto>
        {
            new() { Url = "https://example.com/imported", Title = "Imported", CollectionId = 99 }
        }));
    }

    [Fact]
    public async Task ImportBatchLinksAsync_CreatesCollectionsAndDeduplicatesTagsInBatch()
    {
        using var context = CreateDbContext(nameof(ImportBatchLinksAsync_CreatesCollectionsAndDeduplicatesTagsInBatch));
        context.Collections.Add(new Collection { Id = 1, UserId = 1, Name = "Existing Deck", ShareSlug = "existing-1" });
        context.Tags.Add(new Tag { Id = 10, UserId = 1, Name = "frontend" });
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());

        var added = await service.ImportBatchLinksAsync(1, new List<CreateLinkDto>
        {
            new()
            {
                Url = "https://react.dev",
                Title = "React Docs",
                CollectionName = "Frontend Guides",
                CustomTags = new List<string> { "frontend", "Frontend", "react", "React" }
            },
            new()
            {
                Url = "https://vite.dev",
                Title = "Vite",
                CollectionName = "frontend guides",
                CustomTags = new List<string> { "react", "tooling" }
            },
            new()
            {
                Url = "https://example.org/in-existing",
                Title = "Existing Deck Link",
                CollectionId = 1,
                CustomTags = new List<string> { "tooling" }
            },
            new()
            {
                Url = "javascript:alert(1)",
                Title = "Unsafe Ignored"
            }
        });

        Assert.Equal(3, added);
        Assert.Equal(2, await context.Collections.CountAsync(c => c.UserId == 1));
        Assert.Equal(3, await context.Tags.CountAsync(t => t.UserId == 1));
        Assert.Equal(3, await context.Links.CountAsync(l => l.UserId == 1));

        var reactLink = await context.Links.Include(l => l.LinkTags).ThenInclude(lt => lt.Tag).FirstAsync(l => l.Url == "https://react.dev");
        Assert.Equal(2, reactLink.LinkTags.Count);
    }

    [Fact]
    public async Task SeedUserDataAsync_DeduplicatesExistingAndRepeatedUrls()
    {
        using var context = CreateDbContext(nameof(SeedUserDataAsync_DeduplicatesExistingAndRepeatedUrls));
        context.Links.Add(new LinkItem
        {
            Id = 1,
            UserId = 1,
            Url = "https://already-saved.example.com",
            Title = "Already Saved",
            Domain = "already-saved.example.com"
        });
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());

        var added = await service.SeedUserDataAsync(1, new SeedUserImportDto
        {
            Collections = new List<ImportCollectionSeedDto>
            {
                new()
                {
                    CollectionName = "Curated Mix",
                    Links = new List<string>
                    {
                        "https://already-saved.example.com",
                        "https://new-site-1.example.com",
                        "https://new-site-1.example.com",
                        "javascript:bad()"
                    }
                },
                new()
                {
                    CollectionName = "curated mix",
                    Links = new List<string> { "https://new-site-2.example.com" }
                }
            }
        });

        Assert.Equal(2, added);
        Assert.Equal(1, await context.Collections.CountAsync(c => c.UserId == 1));
        Assert.Equal(3, await context.Links.CountAsync(l => l.UserId == 1));
    }

    [Fact]
    public async Task RenameOrMergeTagAsync_RenamesInPlaceAndMergesCollisionsCleanly()
    {
        using var context = CreateDbContext(nameof(RenameOrMergeTagAsync_RenamesInPlaceAndMergesCollisionsCleanly));
        context.Tags.AddRange(
            new Tag { Id = 1, UserId = 1, Name = "js" },
            new Tag { Id = 2, UserId = 1, Name = "javascript" },
            new Tag { Id = 3, UserId = 1, Name = "react-ui" }
        );
        context.Links.AddRange(
            new LinkItem { Id = 10, UserId = 1, Url = "https://a.example.com", Title = "A", Domain = "a.example.com" },
            new LinkItem { Id = 11, UserId = 1, Url = "https://b.example.com", Title = "B", Domain = "b.example.com" }
        );
        context.LinkTags.AddRange(
            new LinkTag { LinkItemId = 10, TagId = 1 },
            new LinkTag { LinkItemId = 11, TagId = 1 },
            new LinkTag { LinkItemId = 11, TagId = 2 },
            new LinkTag { LinkItemId = 10, TagId = 3 }
        );
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());

        // Merge "js" into existing "javascript" without duplicate LinkTag PK collisions on link 11
        var mergeResult = await service.RenameOrMergeTagAsync(1, new RenameOrMergeTagDto
        {
            SourceTag = "js",
            TargetTag = "javascript"
        });
        Assert.True(mergeResult.MergedIntoExisting);
        Assert.Equal(2, mergeResult.AffectedLinksCount);
        Assert.False(await context.Tags.AnyAsync(t => t.Id == 1));
        Assert.Equal(2, await context.LinkTags.CountAsync(lt => lt.TagId == 2));

        // Rename "react-ui" -> "design-systems"
        var renameResult = await service.RenameOrMergeTagAsync(1, new RenameOrMergeTagDto
        {
            SourceTag = "react-ui",
            TargetTag = "design-systems"
        });
        Assert.False(renameResult.MergedIntoExisting);
        Assert.Equal("design-systems", renameResult.TargetTag);
        Assert.Equal("design-systems", (await context.Tags.FindAsync(3))!.Name);
    }

    [Fact]
    public async Task ExecuteBulkActionAsync_RemoveTagAndDeleteTagAsync_RemovesJoinsAndKeepsLinks()
    {
        using var context = CreateDbContext(nameof(ExecuteBulkActionAsync_RemoveTagAndDeleteTagAsync_RemovesJoinsAndKeepsLinks));
        context.Tags.AddRange(
            new Tag { Id = 1, UserId = 1, Name = "temp" },
            new Tag { Id = 2, UserId = 1, Name = "cleanup" }
        );
        context.Links.AddRange(
            new LinkItem { Id = 1, UserId = 1, Url = "https://1.example.com", Title = "One", Domain = "1.example.com", IsArchived = true },
            new LinkItem { Id = 2, UserId = 1, Url = "https://2.example.com", Title = "Two", Domain = "2.example.com" }
        );
        context.LinkTags.AddRange(
            new LinkTag { LinkItemId = 1, TagId = 1 },
            new LinkTag { LinkItemId = 2, TagId = 1 },
            new LinkTag { LinkItemId = 2, TagId = 2 }
        );
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());

        var removeTagRes = await service.ExecuteBulkActionAsync(1, new BulkLinkActionDto
        {
            LinkIds = [1],
            Action = "removeTag",
            Tag = "temp"
        });
        Assert.Equal(1, removeTagRes.SuccessCount);
        Assert.Single(await context.LinkTags.Where(lt => lt.TagId == 1).ToListAsync());

        // Everything view returns archived + active
        var allItems = await service.GetUserLinksAsync(1, view: "everything");
        Assert.Equal(2, allItems.Count);

        var deleteTagRes = await service.DeleteTagAsync(1, "cleanup");
        Assert.Equal(1, deleteTagRes.RemovedLinksCount);
        Assert.Null(await context.Tags.FindAsync(2));
        Assert.Equal(2, await context.Links.CountAsync());
    }

    [Fact]
    public async Task GetUserLinksPagedAsync_PaginatesFiltersSortsAndClampsParameters()
    {
        using var context = CreateDbContext(nameof(GetUserLinksPagedAsync_PaginatesFiltersSortsAndClampsParameters));
        var now = DateTime.UtcNow;
        context.Links.AddRange(
            new LinkItem { Id = 1, UserId = 1, Url = "https://alpha.example.com", Title = "Alpha", Domain = "alpha.example.com", Rating = 2, CreatedAt = now.AddMinutes(-5) },
            new LinkItem { Id = 2, UserId = 1, Url = "https://bravo.example.com", Title = "Bravo", Domain = "bravo.example.com", Rating = 5, CreatedAt = now.AddMinutes(-4) },
            new LinkItem { Id = 3, UserId = 1, Url = "https://charlie.example.com", Title = "Charlie", Domain = "charlie.example.com", Rating = 3, CreatedAt = now.AddMinutes(-3) },
            new LinkItem { Id = 4, UserId = 1, Url = "https://delta.example.com", Title = "Delta", Domain = "delta.example.com", Rating = 4, CreatedAt = now.AddMinutes(-2) },
            new LinkItem { Id = 5, UserId = 1, Url = "https://archived.example.com", Title = "Archived", Domain = "archived.example.com", Rating = 5, IsArchived = true, CreatedAt = now.AddMinutes(-1) }
        );
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());

        var page1 = await service.GetUserLinksPagedAsync(1, view: "all", sort: "topRated", page: 1, pageSize: 2);
        Assert.Equal(1, page1.Page);
        Assert.Equal(2, page1.PageSize);
        Assert.Equal(4, page1.TotalCount);
        Assert.Equal(2, page1.TotalPages);
        Assert.False(page1.HasPreviousPage);
        Assert.True(page1.HasNextPage);
        Assert.Equal(new[] { "Bravo", "Delta" }, page1.Items.Select(x => x.Title).ToArray());

        var page2 = await service.GetUserLinksPagedAsync(1, view: "all", sort: "topRated", page: 2, pageSize: 2);
        Assert.True(page2.HasPreviousPage);
        Assert.False(page2.HasNextPage);
        Assert.Equal(new[] { "Charlie", "Alpha" }, page2.Items.Select(x => x.Title).ToArray());

        var outOfRange = await service.GetUserLinksPagedAsync(1, view: "all", sort: "topRated", page: 3, pageSize: 2);
        Assert.Empty(outOfRange.Items);
        Assert.True(outOfRange.HasPreviousPage);
        Assert.False(outOfRange.HasNextPage);

        var clamped = await service.GetUserLinksPagedAsync(1, view: "archive", page: -2, pageSize: 500);
        Assert.Equal(1, clamped.Page);
        Assert.Equal(100, clamped.PageSize);
        Assert.Equal(1, clamped.TotalCount);
        Assert.Single(clamped.Items);
        Assert.Equal("Archived", clamped.Items[0].Title);
    }

    [Fact]
    public async Task CheckDuplicateAsync_DetectsCanonicalYouTubeTrackingAndWwwVariants()
    {
        using var context = CreateDbContext(nameof(CheckDuplicateAsync_DetectsCanonicalYouTubeTrackingAndWwwVariants));
        context.Collections.Add(new Collection { Id = 1, UserId = 1, Name = "Learning" });
        context.Links.AddRange(
            new LinkItem
            {
                Id = 10,
                UserId = 1,
                CollectionId = 1,
                Url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123",
                Title = "Classic Tutorial",
                Domain = "youtube.com"
            },
            new LinkItem
            {
                Id = 11,
                UserId = 1,
                CollectionId = 1,
                Url = "https://www.react.dev/learn/",
                Title = "React Learn",
                Domain = "react.dev"
            }
        );
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());

        var ytShortDup = await service.CheckDuplicateAsync(1, "https://youtu.be/dQw4w9WgXcQ?si=tracking123");
        Assert.True(ytShortDup.Exists);
        Assert.Equal("Same YouTube video", ytShortDup.MatchReason);
        Assert.Equal("Learning", ytShortDup.CollectionName);

        var ytShortsDup = await service.CheckDuplicateAsync(1, "https://youtube.com/shorts/dQw4w9WgXcQ");
        Assert.True(ytShortsDup.Exists);
        Assert.Equal("Same YouTube video", ytShortsDup.MatchReason);

        var trackingDup = await service.CheckDuplicateAsync(1, "http://react.dev/learn?utm_source=twitter&fbclid=xyz#intro");
        Assert.True(trackingDup.Exists);
        Assert.Equal("Same canonical URL", trackingDup.MatchReason);

        var nonDup = await service.CheckDuplicateAsync(1, "https://react.dev/reference");
        Assert.False(nonDup.Exists);
    }

    [Fact]
    public async Task CreateLinkAsync_ComputesCanonicalHashAndSafetyStatus()
    {
        using var context = CreateDbContext(nameof(CreateLinkAsync_ComputesCanonicalHashAndSafetyStatus));
        var service = new LinkService(context, new StubMetadataService());

        var created = await service.CreateLinkAsync(1, new CreateLinkDto
        {
            Url = "http://198.51.100.50/setup?utm_source=newsletter",
            Title = "Raw IP Setup"
        });

        Assert.Equal("Warning", created.SafetyStatus);
        Assert.False(string.IsNullOrWhiteSpace(created.SafetyNotes));

        var saved = await context.Links.FindAsync(created.Id);
        Assert.NotNull(saved);
        Assert.False(string.IsNullOrWhiteSpace(saved!.CanonicalUrlHash));
        Assert.Equal(
            LinkService.ComputeCanonicalUrlHash("http://198.51.100.50/setup?fbclid=xyz"),
            saved.CanonicalUrlHash
        );
    }

    [Fact]
    public async Task SummarizeLinkAsync_CachesSummaryAndSupportsForceRefresh()
    {
        using var context = CreateDbContext(nameof(SummarizeLinkAsync_CachesSummaryAndSupportsForceRefresh));
        context.Links.Add(new LinkItem
        {
            Id = 21,
            UserId = 1,
            Url = "https://docs.example.com/architecture",
            Title = "Distributed Systems Guide",
            Notes = "Notes on queues and retries.",
            Domain = "docs.example.com"
        });
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());

        var first = await service.SummarizeLinkAsync(1, 21, forceRefresh: false);
        Assert.False(first.FromCache);
        Assert.Contains("Distributed Systems Guide", first.Summary);

        var cached = await service.SummarizeLinkAsync(1, 21, forceRefresh: false);
        Assert.True(cached.FromCache);
        Assert.Equal(first.Summary, cached.Summary);

        var refreshed = await service.SummarizeLinkAsync(1, 21, forceRefresh: true);
        Assert.False(refreshed.FromCache);
    }

    [Fact]
    public async Task SemanticSearchAsync_ExpandsSynonymsAndAppliesIntentFilters()
    {
        using var context = CreateDbContext(nameof(SemanticSearchAsync_ExpandsSynonymsAndAppliesIntentFilters));
        context.Links.AddRange(
            new LinkItem
            {
                Id = 31,
                UserId = 1,
                Url = "https://kubernetes.io/docs/concepts/workloads/",
                Title = "Kubernetes Container Deployment Guide",
                Notes = "Cluster pods, rolling updates, and orchestration checklists.",
                Domain = "kubernetes.io",
                IsFavorite = true,
                Watched = false
            },
            new LinkItem
            {
                Id = 32,
                UserId = 1,
                Url = "https://css-tricks.com/snippets/css/complete-guide-grid/",
                Title = "CSS Grid Layout Cookbook",
                Notes = "Frontend visual grid patterns.",
                Domain = "css-tricks.com",
                IsFavorite = true,
                Watched = true
            }
        );
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());
        var hits = await service.SemanticSearchAsync(1, "unread favorite k8s cluster", limit: 10);

        Assert.Single(hits);
        Assert.Equal(31, hits[0].Link.Id);
        Assert.True(hits[0].Score > 0);
    }

    [Fact]
    public async Task RunHealthScanAsync_UpdatesLinkHealthPersistenceColumns()
    {
        using var context = CreateDbContext(nameof(RunHealthScanAsync_UpdatesLinkHealthPersistenceColumns));
        context.Links.Add(new LinkItem
        {
            Id = 41,
            UserId = 1,
            Url = "https://example.org/docs",
            Title = "Example Docs",
            Domain = "example.org"
        });
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());
        var scan = await service.RunHealthScanAsync(1, collectionId: null, maxLinks: 10);

        Assert.Equal(1, scan.CheckedCount);
        Assert.Equal(1, scan.AliveCount);
        Assert.Equal(0, scan.BrokenCount);

        var updated = await context.Links.FindAsync(41);
        Assert.NotNull(updated);
        Assert.True(updated!.IsAlive);
        Assert.Equal(200, updated.LastHttpStatus);
        Assert.NotNull(updated.LastCheckedAt);
    }
}
