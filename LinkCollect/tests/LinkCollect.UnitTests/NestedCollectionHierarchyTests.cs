using Microsoft.EntityFrameworkCore;
using LinkCollect.Application.Common.Exceptions;
using LinkCollect.Application.DTOs.Collections;
using LinkCollect.Application.Services;
using LinkCollect.Domain.Entities;
using LinkCollect.Infrastructure.Data;

namespace LinkCollect.UnitTests;

public class NestedCollectionHierarchyTests
{
    private static ApplicationDbContext CreateDbContext(string dbName)
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(databaseName: dbName)
            .Options;
        return new ApplicationDbContext(options);
    }

    [Fact]
    public async Task CreateAndGetCollections_PreservesParentChildHierarchy()
    {
        using var context = CreateDbContext(nameof(CreateAndGetCollections_PreservesParentChildHierarchy));
        context.Users.Add(new User { Id = 1, Email = "tree@example.com", Username = "treeuser", Name = "Tree User", PasswordHash = "h" });
        await context.SaveChangesAsync();

        var service = new CollectionService(context);

        var parent = await service.CreateCollectionAsync(1, new CreateCollectionDto
        {
            CollectionName = "Engineering",
            Description = "Root engineering resources"
        });
        var child = await service.CreateCollectionAsync(1, new CreateCollectionDto
        {
            CollectionName = "Frontend Architecture",
            ParentCollectionId = parent.Id
        });

        Assert.Null(parent.ParentCollectionId);
        Assert.Equal(parent.Id, child.ParentCollectionId);
        Assert.Equal("Engineering", child.ParentCollectionName);

        var all = await service.GetUserCollectionsAsync(1);
        Assert.Equal(2, all.Count);
        var loadedChild = Assert.Single(all, c => c.Id == child.Id);
        Assert.Equal(parent.Id, loadedChild.ParentCollectionId);
        Assert.Equal("Engineering", loadedChild.ParentCollectionName);
    }

    [Fact]
    public async Task CreateCollectionAsync_OtherUsersParent_ThrowsNotFoundException()
    {
        using var context = CreateDbContext(nameof(CreateCollectionAsync_OtherUsersParent_ThrowsNotFoundException));
        context.Users.AddRange(
            new User { Id = 1, Email = "a@example.com", Username = "a", Name = "A", PasswordHash = "h" },
            new User { Id = 2, Email = "b@example.com", Username = "b", Name = "B", PasswordHash = "h" }
        );
        context.Collections.Add(new Collection { Id = 42, UserId = 2, Name = "Bob Folder", ShareSlug = "bob-42" });
        await context.SaveChangesAsync();

        var service = new CollectionService(context);

        await Assert.ThrowsAsync<NotFoundException>(() => service.CreateCollectionAsync(1, new CreateCollectionDto
        {
            CollectionName = "IDOR Subfolder",
            ParentCollectionId = 42
        }));
    }

    [Fact]
    public async Task UpdateCollectionAsync_CircularOrSelfParent_ThrowsBadRequestException()
    {
        using var context = CreateDbContext(nameof(UpdateCollectionAsync_CircularOrSelfParent_ThrowsBadRequestException));
        context.Users.Add(new User { Id = 1, Email = "cyc@example.com", Username = "cyc", Name = "Cyc", PasswordHash = "h" });
        await context.SaveChangesAsync();

        var service = new CollectionService(context);
        var root = await service.CreateCollectionAsync(1, new CreateCollectionDto { CollectionName = "Root" });
        var child = await service.CreateCollectionAsync(1, new CreateCollectionDto { CollectionName = "Child", ParentCollectionId = root.Id });
        var grandchild = await service.CreateCollectionAsync(1, new CreateCollectionDto { CollectionName = "Grandchild", ParentCollectionId = child.Id });

        await Assert.ThrowsAsync<BadRequestException>(() => service.UpdateCollectionAsync(1, root.Id, new UpdateCollectionDto
        {
            ParentCollectionId = root.Id
        }));

        await Assert.ThrowsAsync<BadRequestException>(() => service.UpdateCollectionAsync(1, root.Id, new UpdateCollectionDto
        {
            ParentCollectionId = grandchild.Id
        }));
    }

    [Fact]
    public async Task DeleteCollectionAsync_ReparentsDirectChildrenUpOneLevel()
    {
        using var context = CreateDbContext(nameof(DeleteCollectionAsync_ReparentsDirectChildrenUpOneLevel));
        context.Users.Add(new User { Id = 1, Email = "del@example.com", Username = "deluser", Name = "Del", PasswordHash = "h" });
        await context.SaveChangesAsync();

        var service = new CollectionService(context);
        var root = await service.CreateCollectionAsync(1, new CreateCollectionDto { CollectionName = "Root" });
        var middle = await service.CreateCollectionAsync(1, new CreateCollectionDto { CollectionName = "Middle", ParentCollectionId = root.Id });
        var leaf = await service.CreateCollectionAsync(1, new CreateCollectionDto { CollectionName = "Leaf", ParentCollectionId = middle.Id });

        await service.DeleteCollectionAsync(1, middle.Id);

        var remaining = await service.GetUserCollectionsAsync(1);
        Assert.Equal(2, remaining.Count);
        var promotedLeaf = Assert.Single(remaining, c => c.Id == leaf.Id);
        Assert.Equal(root.Id, promotedLeaf.ParentCollectionId);
        Assert.Equal("Root", promotedLeaf.ParentCollectionName);

        var cleared = await service.UpdateCollectionAsync(1, leaf.Id, new UpdateCollectionDto { ClearParent = true });
        Assert.Null(cleared.ParentCollectionId);
        Assert.Null(cleared.ParentCollectionName);
    }
}
