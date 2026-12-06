using Microsoft.EntityFrameworkCore;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Domain.Entities;

namespace LinkCollect.Infrastructure.Data;

public class ApplicationDbContext : DbContext, IApplicationDbContext
{
    public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options) : base(options)
    {
    }

    public DbSet<User> Users => Set<User>();
    public DbSet<Collection> Collections => Set<Collection>();
    public DbSet<LinkItem> Links => Set<LinkItem>();
    public DbSet<Tag> Tags => Set<Tag>();
    public DbSet<LinkTag> LinkTags => Set<LinkTag>();
    public DbSet<FriendRequest> FriendRequests => Set<FriendRequest>();
    public DbSet<Friendship> Friendships => Set<Friendship>();
    public DbSet<CollectionRating> CollectionRatings => Set<CollectionRating>();
    public DbSet<DirectMessage> DirectMessages => Set<DirectMessage>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // User
        modelBuilder.Entity<User>(entity =>
        {
            entity.HasKey(u => u.Id);
            entity.HasIndex(u => u.Email).IsUnique();
            entity.HasIndex(u => u.Username).IsUnique();
            entity.Property(u => u.Email).IsRequired().HasMaxLength(255);
            entity.Property(u => u.Username).IsRequired().HasMaxLength(100);
            entity.Property(u => u.Name).HasMaxLength(150);
            entity.Property(u => u.RoleTitle).HasMaxLength(150);
            entity.Property(u => u.Location).HasMaxLength(150);
            entity.Property(u => u.Bio).HasMaxLength(500);
            entity.Property(u => u.AvatarUrl).HasColumnType("longtext");
            entity.Property(u => u.CoverUrl).HasColumnType("longtext");
            entity.Property(u => u.SocialLinksJson).HasColumnType("longtext");
            entity.Property(u => u.PasswordHash).IsRequired().HasMaxLength(255);
            entity.Property(u => u.TokenVersion).HasDefaultValue(1);
        });

        // Collection
        modelBuilder.Entity<Collection>(entity =>
        {
            entity.HasKey(c => c.Id);
            entity.Property(c => c.Name).IsRequired().HasMaxLength(150);
            entity.Property(c => c.Description).HasMaxLength(500);
            entity.Property(c => c.IsPublic).HasDefaultValue(false);
            entity.Property(c => c.ShareSlug).HasMaxLength(64);
            entity.HasIndex(c => c.ShareSlug).IsUnique();
            entity.HasIndex(c => new { c.UserId, c.Name });
            entity.HasIndex(c => new { c.UserId, c.IsPublic });
            entity.HasIndex(c => new { c.UserId, c.ParentCollectionId });

            entity.HasOne(c => c.User)
                .WithMany(u => u.Collections)
                .HasForeignKey(c => c.UserId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(c => c.ParentCollection)
                .WithMany(c => c.ChildCollections)
                .HasForeignKey(c => c.ParentCollectionId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        // LinkItem
        modelBuilder.Entity<LinkItem>(entity =>
        {
            entity.HasKey(l => l.Id);
            entity.Property(l => l.Url).IsRequired().HasColumnType("longtext");
            entity.Property(l => l.Title).HasMaxLength(500);
            entity.Property(l => l.Domain).HasMaxLength(255);
            entity.Property(l => l.ThumbnailUrl).HasColumnType("longtext");
            entity.Property(l => l.CanonicalUrlHash).HasMaxLength(64);
            entity.Property(l => l.Summary).HasColumnType("longtext");
            entity.Property(l => l.KeyTopicsJson).HasColumnType("longtext");
            entity.Property(l => l.SafetyStatus).HasMaxLength(32);
            entity.Property(l => l.SafetyNotes).HasMaxLength(500);
            entity.Property(l => l.IsPublic).HasDefaultValue(false);
            entity.Property(l => l.IsDeleted).HasDefaultValue(false);

            entity.HasIndex(l => l.UserId);
            entity.HasIndex(l => l.CollectionId);
            entity.HasIndex(l => new { l.UserId, l.CanonicalUrlHash });
            entity.HasIndex(l => new { l.UserId, l.IsFavorite });
            entity.HasIndex(l => new { l.UserId, l.IsReadLater });
            entity.HasIndex(l => new { l.UserId, l.IsArchived });
            entity.HasIndex(l => new { l.UserId, l.IsDeleted, l.DeletedAt });
            entity.HasIndex(l => new { l.UserId, l.IsDeleted, l.IsArchived, l.CreatedAt });
            entity.HasIndex(l => new { l.UserId, l.IsPublic });
            entity.HasIndex(l => new { l.CollectionId, l.IsPublic });
            entity.HasIndex(l => new { l.UserId, l.IsArchived, l.CreatedAt });
            entity.HasIndex(l => new { l.UserId, l.CollectionId, l.IsArchived });
            entity.HasIndex(l => new { l.CollectionId, l.IsPublic, l.IsArchived });
            entity.HasIndex(l => new { l.UserId, l.Domain });
            entity.HasIndex(l => new { l.UserId, l.Url }).HasPrefixLength(0, 255);

            entity.HasOne(l => l.User)
                .WithMany(u => u.Links)
                .HasForeignKey(l => l.UserId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(l => l.Collection)
                .WithMany(c => c.Links)
                .HasForeignKey(l => l.CollectionId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        // Tag
        modelBuilder.Entity<Tag>(entity =>
        {
            entity.HasKey(t => t.Id);
            entity.Property(t => t.Name).IsRequired().HasMaxLength(100);
            entity.HasIndex(t => new { t.UserId, t.Name });

            entity.HasOne(t => t.User)
                .WithMany(u => u.Tags)
                .HasForeignKey(t => t.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // LinkTag (Many-to-Many Join)
        modelBuilder.Entity<LinkTag>(entity =>
        {
            entity.HasKey(lt => new { lt.LinkItemId, lt.TagId });

            entity.HasOne(lt => lt.LinkItem)
                .WithMany(l => l.LinkTags)
                .HasForeignKey(lt => lt.LinkItemId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(lt => lt.Tag)
                .WithMany(t => t.LinkTags)
                .HasForeignKey(lt => lt.TagId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // FriendRequest
        modelBuilder.Entity<FriendRequest>(entity =>
        {
            entity.HasKey(fr => fr.Id);
            entity.Property(fr => fr.Status).IsRequired().HasMaxLength(20);
            entity.HasIndex(fr => new { fr.SenderId, fr.ReceiverId }).IsUnique();
            entity.HasIndex(fr => new { fr.ReceiverId, fr.Status });

            entity.HasOne(fr => fr.Sender)
                .WithMany(u => u.SentFriendRequests)
                .HasForeignKey(fr => fr.SenderId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(fr => fr.Receiver)
                .WithMany(u => u.ReceivedFriendRequests)
                .HasForeignKey(fr => fr.ReceiverId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // Friendship
        modelBuilder.Entity<Friendship>(entity =>
        {
            entity.HasKey(f => f.Id);
            entity.HasIndex(f => new { f.User1Id, f.User2Id }).IsUnique();
            entity.HasIndex(f => f.User1Id);
            entity.HasIndex(f => f.User2Id);

            entity.HasOne(f => f.User1)
                .WithMany(u => u.FriendshipsAsUser1)
                .HasForeignKey(f => f.User1Id)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(f => f.User2)
                .WithMany(u => u.FriendshipsAsUser2)
                .HasForeignKey(f => f.User2Id)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // CollectionRating
        modelBuilder.Entity<CollectionRating>(entity =>
        {
            entity.HasKey(r => r.Id);
            entity.Property(r => r.Review).HasMaxLength(500);
            entity.HasIndex(r => new { r.CollectionId, r.UserId }).IsUnique();
            entity.HasIndex(r => r.CollectionId);

            entity.HasOne(r => r.Collection)
                .WithMany(c => c.Ratings)
                .HasForeignKey(r => r.CollectionId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(r => r.User)
                .WithMany(u => u.CollectionRatings)
                .HasForeignKey(r => r.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // DirectMessage
        modelBuilder.Entity<DirectMessage>(entity =>
        {
            entity.HasKey(m => m.Id);
            entity.Property(m => m.Content).IsRequired().HasMaxLength(2000);
            entity.Property(m => m.SharedUrl).HasMaxLength(2048);
            entity.Property(m => m.SharedTitle).HasMaxLength(300);

            entity.HasIndex(m => new { m.SenderId, m.ReceiverId, m.CreatedAt });
            entity.HasIndex(m => new { m.ReceiverId, m.IsRead, m.CreatedAt });

            entity.HasOne(m => m.Sender)
                .WithMany()
                .HasForeignKey(m => m.SenderId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(m => m.Receiver)
                .WithMany()
                .HasForeignKey(m => m.ReceiverId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
