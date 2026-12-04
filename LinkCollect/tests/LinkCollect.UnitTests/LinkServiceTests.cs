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
}
