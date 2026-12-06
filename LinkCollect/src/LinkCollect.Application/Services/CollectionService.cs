using Microsoft.EntityFrameworkCore;
using LinkCollect.Application.Common.Exceptions;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Application.DTOs.Collections;
using LinkCollect.Domain.Entities;

namespace LinkCollect.Application.Services;

public class CollectionService : ICollectionService
{
    private readonly IApplicationDbContext _context;

    public CollectionService(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<List<CollectionDto>> GetUserCollectionsAsync(int userId, CancellationToken cancellationToken = default)
    {
        return await _context.Collections
            .AsNoTracking()
            .Where(c => c.UserId == userId)
            .OrderBy(c => c.CreatedAt)
            .Select(c => new CollectionDto
            {
                Id = c.Id,
                CollectionName = c.Name,
                Description = c.Description,
                ParentCollectionId = c.ParentCollectionId,
                ParentCollectionName = c.ParentCollection != null ? c.ParentCollection.Name : null,
                IsPublic = c.IsPublic,
                ShareSlug = c.IsPublic ? c.ShareSlug : null,
                TotalLinks = c.Links.Count(l => !l.IsDeleted),
                AverageRating = c.Ratings.Any() ? Math.Round(c.Ratings.Average(r => r.Score), 1) : 0,
                TotalRatings = c.Ratings.Count,
                CreatedAt = c.CreatedAt,
                UpdatedAt = c.UpdatedAt
            })
            .ToListAsync(cancellationToken);
    }

    public async Task<CollectionDto> CreateCollectionAsync(int userId, CreateCollectionDto request, CancellationToken cancellationToken = default)
    {
        var trimmedName = request.CollectionName.Trim();

        var exists = await _context.Collections
            .AnyAsync(c => c.UserId == userId && c.Name.ToLower() == trimmedName.ToLower(), cancellationToken);

        if (exists)
        {
            throw new BadRequestException("A collection with this name already exists.");
        }

        int? parentId = null;
        string? parentName = null;
        if (request.ParentCollectionId.HasValue && request.ParentCollectionId.Value > 0)
        {
            var parent = await _context.Collections
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.Id == request.ParentCollectionId.Value && c.UserId == userId, cancellationToken);

            if (parent == null)
            {
                throw new NotFoundException("Parent collection not found.");
            }

            parentId = parent.Id;
            parentName = parent.Name;
        }

        var collection = new Collection
        {
            UserId = userId,
            Name = trimmedName,
            Description = request.Description?.Trim(),
            ParentCollectionId = parentId,
            IsPublic = request.IsPublic,
            ShareSlug = Collection.GenerateShareSlug(),
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        _context.Collections.Add(collection);
        await _context.SaveChangesAsync(cancellationToken);

        return new CollectionDto
        {
            Id = collection.Id,
            CollectionName = collection.Name,
            Description = collection.Description,
            ParentCollectionId = collection.ParentCollectionId,
            ParentCollectionName = parentName,
            IsPublic = collection.IsPublic,
            ShareSlug = collection.IsPublic ? collection.ShareSlug : null,
            TotalLinks = 0,
            AverageRating = 0,
            TotalRatings = 0,
            CreatedAt = collection.CreatedAt,
            UpdatedAt = collection.UpdatedAt
        };
    }

    public async Task<CollectionDto> UpdateCollectionAsync(int userId, int collectionId, UpdateCollectionDto request, CancellationToken cancellationToken = default)
    {
        var collection = await _context.Collections
            .Include(c => c.Links)
            .Include(c => c.Ratings)
            .FirstOrDefaultAsync(c => c.Id == collectionId && c.UserId == userId, cancellationToken);

        if (collection == null)
        {
            throw new NotFoundException("Collection not found.");
        }

        if (!string.IsNullOrWhiteSpace(request.CollectionName))
        {
            var trimmedName = request.CollectionName.Trim();
            var nameConflict = await _context.Collections
                .AnyAsync(c => c.UserId == userId && c.Id != collectionId && c.Name.ToLower() == trimmedName.ToLower(), cancellationToken);

            if (nameConflict)
            {
                throw new BadRequestException("Another collection with this name already exists.");
            }

            collection.Name = trimmedName;
        }

        if (request.Description != null)
        {
            collection.Description = request.Description.Trim();
        }

        if (request.ClearParent || request.ParentCollectionId == 0)
        {
            collection.ParentCollectionId = null;
        }
        else if (request.ParentCollectionId.HasValue && request.ParentCollectionId.Value > 0)
        {
            var targetParentId = request.ParentCollectionId.Value;
            if (targetParentId == collectionId)
            {
                throw new BadRequestException("A collection cannot be its own parent.");
            }

            var userCollections = await _context.Collections
                .AsNoTracking()
                .Where(c => c.UserId == userId)
                .Select(c => new { c.Id, c.ParentCollectionId })
                .ToListAsync(cancellationToken);

            var byId = userCollections.ToDictionary(c => c.Id, c => c.ParentCollectionId);
            if (!byId.ContainsKey(targetParentId))
            {
                throw new NotFoundException("Parent collection not found.");
            }

            // Walk ancestor chain of the target parent to block any circular nesting (A -> B -> A)
            var visited = new HashSet<int> { collectionId };
            int? cursor = targetParentId;
            while (cursor.HasValue)
            {
                if (!visited.Add(cursor.Value))
                {
                    throw new BadRequestException("Circular sub-collection hierarchy is not allowed.");
                }
                cursor = byId.TryGetValue(cursor.Value, out var nextParentId) ? nextParentId : null;
            }

            collection.ParentCollectionId = targetParentId;
        }

        if (request.IsPublic.HasValue)
        {
            var wasPublic = collection.IsPublic;
            collection.IsPublic = request.IsPublic.Value;
            // Issue a fresh share slug when transitioning Private -> Public so previously revoked links cannot reactivate
            if (collection.IsPublic && (!wasPublic || string.IsNullOrWhiteSpace(collection.ShareSlug)))
            {
                collection.ShareSlug = Collection.GenerateShareSlug();
            }
        }

        collection.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync(cancellationToken);

        string? parentName = null;
        if (collection.ParentCollectionId.HasValue)
        {
            parentName = await _context.Collections
                .AsNoTracking()
                .Where(c => c.Id == collection.ParentCollectionId.Value && c.UserId == userId)
                .Select(c => c.Name)
                .FirstOrDefaultAsync(cancellationToken);
        }

        return new CollectionDto
        {
            Id = collection.Id,
            CollectionName = collection.Name,
            Description = collection.Description,
            ParentCollectionId = collection.ParentCollectionId,
            ParentCollectionName = parentName,
            IsPublic = collection.IsPublic,
            ShareSlug = collection.IsPublic ? collection.ShareSlug : null,
            TotalLinks = collection.Links.Count(l => !l.IsDeleted),
            AverageRating = collection.Ratings.Any() ? Math.Round(collection.Ratings.Average(r => r.Score), 1) : 0,
            TotalRatings = collection.Ratings.Count,
            CreatedAt = collection.CreatedAt,
            UpdatedAt = collection.UpdatedAt
        };
    }

    public async Task DeleteCollectionAsync(int userId, int collectionId, CancellationToken cancellationToken = default)
    {
        var collection = await _context.Collections
            .Include(c => c.Links)
            .FirstOrDefaultAsync(c => c.Id == collectionId && c.UserId == userId, cancellationToken);

        if (collection == null)
        {
            throw new NotFoundException("Collection not found.");
        }

        // Reparent any sub-collections up one level cleanly before deleting so children are preserved and FK constraints hold
        var childCollections = await _context.Collections
            .Where(c => c.UserId == userId && c.ParentCollectionId == collectionId)
            .ToListAsync(cancellationToken);

        foreach (var child in childCollections)
        {
            child.ParentCollectionId = collection.ParentCollectionId;
            child.UpdatedAt = DateTime.UtcNow;
        }

        // When a collection is deleted, delete its direct links so collections behave cleanly as folders.
        _context.Links.RemoveRange(collection.Links);
        _context.Collections.Remove(collection);

        await _context.SaveChangesAsync(cancellationToken);
    }
}
