using Microsoft.EntityFrameworkCore;
using LinkCollect.Application.Common.Exceptions;
using LinkCollect.Application.DTOs.Links;
using LinkCollect.Application.Services;
using LinkCollect.Domain.Entities;
using LinkCollect.Infrastructure.Data;

namespace LinkCollect.UnitTests;

public class SoftDeleteTrashTests
{
    private static ApplicationDbContext CreateDbContext(string dbName)
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(databaseName: dbName)
            .Options;
        return new ApplicationDbContext(options);
    }

    [Fact]
    public async Task SoftDeleteAndRestore_PreservesTagsExcludesFromActiveAndRestoresCleanly()
    {
        using var context = CreateDbContext(nameof(SoftDeleteAndRestore_PreservesTagsExcludesFromActiveAndRestoresCleanly));
        context.Users.Add(new User { Id = 1, Email = "trash@example.com", Username = "trashu", Name = "Trash U", PasswordHash = "h" });
        context.Collections.Add(new Collection { Id = 10, UserId = 1, Name = "Saved Docs", ShareSlug = "saved-10", IsPublic = true });
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());
        var colService = new CollectionService(context);

        var created = await service.CreateLinkAsync(1, new CreateLinkDto
        {
            Url = "https://example.org/react-guide",
            Title = "React Guide",
            CollectionId = 10,
            IsPublic = true,
            CustomTags = ["react", "frontend"]
        });

        // Soft delete moves link to Trash, keeps record cleanly, hides from active views & duplicates
        await service.DeleteLinkAsync(1, created.Id);

        Assert.Empty(await service.GetUserLinksAsync(1, view: "everything"));
        var trash = await service.GetTrashLinksAsync(1);
        var trashed = Assert.Single(trash);
        Assert.True(trashed.IsDeleted);
        Assert.NotNull(trashed.DeletedAt);
        Assert.Equal(new[] { "frontend", "react" }, trashed.CustomTags.OrderBy(t => t).ToArray());

        var dup = await service.CheckDuplicateAsync(1, "https://example.org/react-guide");
        Assert.False(dup.Exists);

        var colsWhileTrashed = await colService.GetUserCollectionsAsync(1);
        Assert.Equal(0, Assert.Single(colsWhileTrashed).TotalLinks);

        await Assert.ThrowsAsync<NotFoundException>(() => service.GetLinkByIdAsync(1, created.Id));

        // Restore puts item back with collection and tags intact
        var restored = await service.RestoreLinkAsync(1, created.Id);
        Assert.False(restored.IsDeleted);
        Assert.Null(restored.DeletedAt);
        Assert.Equal(10, restored.CollectionId);
        Assert.Equal(new[] { "frontend", "react" }, restored.CustomTags.OrderBy(t => t).ToArray());
        Assert.Single(await service.GetUserLinksAsync(1, view: "everything"));
        Assert.Empty(await service.GetTrashLinksAsync(1));
    }

    [Fact]
    public async Task BulkSoftDeleteRestoreAndEmptyTrash_BehaveCorrectlyAndSafely()
    {
        using var context = CreateDbContext(nameof(BulkSoftDeleteRestoreAndEmptyTrash_BehaveCorrectlyAndSafely));
        context.Users.Add(new User { Id = 1, Email = "btrash@example.com", Username = "btrash", Name = "B Trash", PasswordHash = "h" });
        await context.SaveChangesAsync();

        var service = new LinkService(context, new StubMetadataService());
        var a = await service.CreateLinkAsync(1, new CreateLinkDto { Url = "https://example.org/a", Title = "Item A" });
        var b = await service.CreateLinkAsync(1, new CreateLinkDto { Url = "https://example.org/b", Title = "Item B" });

        var bulkDel = await service.ExecuteBulkActionAsync(1, new BulkLinkActionDto
        {
            LinkIds = [a.Id, b.Id],
            Action = "delete"
        });
        Assert.Equal(2, bulkDel.SuccessCount);
        Assert.Equal(2, (await service.GetTrashLinksAsync(1)).Count);

        var bulkRestore = await service.ExecuteBulkActionAsync(1, new BulkLinkActionDto
        {
            LinkIds = [a.Id],
            Action = "restore"
        });
        Assert.Equal(1, bulkRestore.SuccessCount);
        Assert.Single(await service.GetUserLinksAsync(1));
        Assert.Single(await service.GetTrashLinksAsync(1));

        var emptied = await service.EmptyTrashAsync(1);
        Assert.Equal(1, emptied);
        Assert.Empty(await service.GetTrashLinksAsync(1));
        Assert.Single(await service.GetUserLinksAsync(1));
    }
}
