using Microsoft.EntityFrameworkCore;
using LinkCollect.Application.Common.Exceptions;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Application.DTOs.Chat;
using LinkCollect.Application.DTOs.Friends;
using LinkCollect.Application.Services;
using LinkCollect.Domain.Entities;
using LinkCollect.Infrastructure.Data;

namespace LinkCollect.UnitTests;

internal sealed class StubFriendService : IFriendService
{
    public HashSet<(int A, int B)> Pairs { get; } = new();
    public List<FriendDto> FriendsForUser { get; } = new();

    public void AddFriendship(User u1, User u2)
    {
        var low = Math.Min(u1.Id, u2.Id);
        var high = Math.Max(u1.Id, u2.Id);
        Pairs.Add((low, high));
    }

    public Task<bool> AreFriendsAsync(int userA, int userB, CancellationToken cancellationToken = default)
    {
        var low = Math.Min(userA, userB);
        var high = Math.Max(userA, userB);
        return Task.FromResult(Pairs.Contains((low, high)));
    }

    public Task<List<FriendDto>> GetFriendsAsync(int currentUserId, CancellationToken cancellationToken = default)
        => Task.FromResult(FriendsForUser.Where(f => f.Id != currentUserId).ToList());

    public Task<List<FriendRequestDto>> GetPendingRequestsAsync(int currentUserId, CancellationToken cancellationToken = default)
        => Task.FromResult(new List<FriendRequestDto>());

    public Task<FriendRequestDto> SendFriendRequestAsync(int currentUserId, SendFriendRequestDto request, CancellationToken cancellationToken = default)
        => throw new NotImplementedException();

    public Task AcceptFriendRequestAsync(int currentUserId, int requestId, CancellationToken cancellationToken = default)
        => throw new NotImplementedException();

    public Task RejectFriendRequestAsync(int currentUserId, int requestId, CancellationToken cancellationToken = default)
        => throw new NotImplementedException();

    public Task RemoveFriendAsync(int currentUserId, int friendUserId, CancellationToken cancellationToken = default)
        => throw new NotImplementedException();

    public Task<List<UserSearchDto>> SearchUsersAsync(int currentUserId, string query, CancellationToken cancellationToken = default)
        => Task.FromResult(new List<UserSearchDto>());
}

public class ChatServiceTests
{
    private static ApplicationDbContext CreateDbContext(string dbName)
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(databaseName: dbName)
            .Options;
        return new ApplicationDbContext(options);
    }

    [Fact]
    public async Task SendMessageAsync_NonFriends_ThrowsNotFoundException()
    {
        using var context = CreateDbContext(nameof(SendMessageAsync_NonFriends_ThrowsNotFoundException));
        context.Users.AddRange(
            new User { Id = 1, Email = "a@example.com", Username = "alice", Name = "Alice", PasswordHash = "h" },
            new User { Id = 2, Email = "b@example.com", Username = "bob", Name = "Bob", PasswordHash = "h" }
        );
        await context.SaveChangesAsync();

        var friendStub = new StubFriendService();
        var service = new ChatService(context, friendStub);

        await Assert.ThrowsAsync<NotFoundException>(() => service.SendMessageAsync(1, new SendMessageRequestDto
        {
            ReceiverId = 2,
            Content = "Hello stranger"
        }));
    }

    [Fact]
    public async Task SendMessageAsync_UnsafeSharedUrl_ThrowsBadRequestException()
    {
        using var context = CreateDbContext(nameof(SendMessageAsync_UnsafeSharedUrl_ThrowsBadRequestException));
        var alice = new User { Id = 1, Email = "a@example.com", Username = "alice", Name = "Alice", PasswordHash = "h" };
        var bob = new User { Id = 2, Email = "b@example.com", Username = "bob", Name = "Bob", PasswordHash = "h" };
        context.Users.AddRange(alice, bob);
        await context.SaveChangesAsync();

        var friendStub = new StubFriendService();
        friendStub.AddFriendship(alice, bob);
        var service = new ChatService(context, friendStub);

        await Assert.ThrowsAsync<BadRequestException>(() => service.SendMessageAsync(1, new SendMessageRequestDto
        {
            ReceiverId = 2,
            Content = "Click this",
            SharedUrl = "javascript:alert(1)"
        }));
    }

    [Fact]
    public async Task SendMessageAsync_OtherUsersPrivateLinkId_ThrowsNotFoundException()
    {
        using var context = CreateDbContext(nameof(SendMessageAsync_OtherUsersPrivateLinkId_ThrowsNotFoundException));
        var alice = new User { Id = 1, Email = "a@example.com", Username = "alice", Name = "Alice", PasswordHash = "h" };
        var bob = new User { Id = 2, Email = "b@example.com", Username = "bob", Name = "Bob", PasswordHash = "h" };
        context.Users.AddRange(alice, bob);
        context.Links.Add(new LinkItem { Id = 99, UserId = 2, Url = "https://secret.example.com", Title = "Bob Private" });
        await context.SaveChangesAsync();

        var friendStub = new StubFriendService();
        friendStub.AddFriendship(alice, bob);
        var service = new ChatService(context, friendStub);

        await Assert.ThrowsAsync<NotFoundException>(() => service.SendMessageAsync(1, new SendMessageRequestDto
        {
            ReceiverId = 2,
            Content = "Leaking link",
            SharedLinkId = 99
        }));
    }

    [Fact]
    public async Task SendMessageAndMarkRead_ConfirmedFriends_UpdatesUnreadAndConversationHistory()
    {
        using var context = CreateDbContext(nameof(SendMessageAndMarkRead_ConfirmedFriends_UpdatesUnreadAndConversationHistory));
        var alice = new User { Id = 1, Email = "a@example.com", Username = "alice", Name = "Alice", PasswordHash = "h" };
        var bob = new User { Id = 2, Email = "b@example.com", Username = "bob", Name = "Bob", PasswordHash = "h" };
        context.Users.AddRange(alice, bob);
        context.Links.Add(new LinkItem
        {
            Id = 55,
            UserId = 1,
            Url = "https://react.dev/learn",
            Title = "React Official Learn",
            Domain = "react.dev"
        });
        await context.SaveChangesAsync();

        var friendStub = new StubFriendService();
        friendStub.AddFriendship(alice, bob);
        friendStub.FriendsForUser.AddRange(new[]
        {
            new FriendDto { Id = 1, Username = "alice", Name = "Alice" },
            new FriendDto { Id = 2, Username = "bob", Name = "Bob" }
        });

        var service = new ChatService(context, friendStub);

        var sent = await service.SendMessageAsync(1, new SendMessageRequestDto
        {
            ReceiverId = 2,
            Content = "Check out these React docs!",
            SharedLinkId = 55
        });

        Assert.Equal(1, sent.SenderId);
        Assert.Equal(2, sent.ReceiverId);
        Assert.Equal("https://react.dev/learn", sent.SharedUrl);
        Assert.Equal("React Official Learn", sent.SharedTitle);
        Assert.False(sent.IsRead);

        Assert.Equal(1, await service.GetUnreadCountAsync(2));
        Assert.Equal(0, await service.GetUnreadCountAsync(1));

        var bobConversations = await service.GetConversationsAsync(2);
        var aliceConv = Assert.Single(bobConversations);
        Assert.Equal(1, aliceConv.FriendId);
        Assert.Equal(1, aliceConv.UnreadCount);
        Assert.Equal("Check out these React docs!", aliceConv.LastMessage);

        var marked = await service.MarkConversationReadAsync(2, 1);
        Assert.Equal(1, marked);
        Assert.Equal(0, await service.GetUnreadCountAsync(2));

        var history = await service.GetMessagesAsync(2, 1);
        var msg = Assert.Single(history);
        Assert.True(msg.IsRead);
    }
}
