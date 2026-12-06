using Microsoft.EntityFrameworkCore;
using LinkCollect.Application.Common.Exceptions;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Application.DTOs.Chat;
using LinkCollect.Domain.Entities;

namespace LinkCollect.Application.Services;

public class ChatService : IChatService
{
    private readonly IApplicationDbContext _context;
    private readonly IFriendService _friendService;

    public ChatService(IApplicationDbContext context, IFriendService friendService)
    {
        _context = context;
        _friendService = friendService;
    }

    public async Task<List<ChatConversationDto>> GetConversationsAsync(int userId, CancellationToken cancellationToken = default)
    {
        var friends = await _friendService.GetFriendsAsync(userId, cancellationToken);
        if (friends.Count == 0)
        {
            return new List<ChatConversationDto>();
        }

        var friendIds = friends.Select(f => f.Id).ToHashSet();
        var relevantMessages = await _context.DirectMessages
            .AsNoTracking()
            .Where(m =>
                (m.SenderId == userId && friendIds.Contains(m.ReceiverId)) ||
                (m.ReceiverId == userId && friendIds.Contains(m.SenderId)))
            .OrderByDescending(m => m.Id)
            .ToListAsync(cancellationToken);

        var latestByFriend = new Dictionary<int, DirectMessage>();
        var unreadByFriend = new Dictionary<int, int>();

        foreach (var msg in relevantMessages)
        {
            var peerId = msg.SenderId == userId ? msg.ReceiverId : msg.SenderId;
            if (!latestByFriend.ContainsKey(peerId))
            {
                latestByFriend[peerId] = msg;
            }
            if (msg.ReceiverId == userId && !msg.IsRead)
            {
                unreadByFriend[peerId] = unreadByFriend.GetValueOrDefault(peerId, 0) + 1;
            }
        }

        return friends
            .Select(f =>
            {
                latestByFriend.TryGetValue(f.Id, out var latest);
                var preview = latest is null
                    ? null
                    : (!string.IsNullOrWhiteSpace(latest.Content)
                        ? latest.Content
                        : (latest.SharedTitle ?? latest.SharedUrl));

                return new ChatConversationDto
                {
                    FriendId = f.Id,
                    Username = f.Username,
                    Name = string.IsNullOrWhiteSpace(f.Name) ? f.Username : f.Name,
                    AvatarUrl = f.AvatarUrl,
                    UnreadCount = unreadByFriend.GetValueOrDefault(f.Id, 0),
                    LastMessage = preview,
                    LastMessageAt = latest?.CreatedAt,
                    LastSenderId = latest?.SenderId
                };
            })
            .OrderByDescending(c => c.LastMessageAt.HasValue)
            .ThenByDescending(c => c.LastMessageAt)
            .ThenBy(c => c.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public async Task<List<DirectMessageDto>> GetMessagesAsync(
        int userId,
        int friendId,
        int take = 50,
        int? beforeId = null,
        CancellationToken cancellationToken = default)
    {
        await EnsureFriendsAsync(userId, friendId, cancellationToken);

        var clampedTake = Math.Clamp(take, 1, 100);
        var query = _context.DirectMessages
            .AsNoTracking()
            .Include(m => m.Sender)
            .Where(m =>
                (m.SenderId == userId && m.ReceiverId == friendId) ||
                (m.SenderId == friendId && m.ReceiverId == userId));

        if (beforeId.HasValue && beforeId.Value > 0)
        {
            query = query.Where(m => m.Id < beforeId.Value);
        }

        var rows = await query
            .OrderByDescending(m => m.Id)
            .Take(clampedTake)
            .ToListAsync(cancellationToken);

        rows.Reverse();
        return rows.Select(m => MapToDto(m)).ToList();
    }

    public async Task<DirectMessageDto> SendMessageAsync(
        int senderId,
        SendMessageRequestDto request,
        CancellationToken cancellationToken = default)
    {
        await EnsureFriendsAsync(senderId, request.ReceiverId, cancellationToken);

        var cleanContent = (request.Content ?? string.Empty).Trim();
        var cleanUrl = NormalizeSafeHttpUrl(request.SharedUrl);
        var cleanTitle = string.IsNullOrWhiteSpace(request.SharedTitle)
            ? null
            : request.SharedTitle.Trim();

        if (cleanTitle?.Length > 300)
        {
            cleanTitle = cleanTitle[..300];
        }

        int? verifiedLinkId = null;
        if (request.SharedLinkId.HasValue)
        {
            var ownedLink = await _context.Links
                .AsNoTracking()
                .FirstOrDefaultAsync(
                    l => l.Id == request.SharedLinkId.Value && l.UserId == senderId && !l.IsDeleted,
                    cancellationToken);

            if (ownedLink == null)
            {
                throw new NotFoundException("Shared link not found in your library.");
            }

            verifiedLinkId = ownedLink.Id;
            cleanUrl ??= NormalizeSafeHttpUrl(ownedLink.Url);
            cleanTitle ??= string.IsNullOrWhiteSpace(ownedLink.Title) ? ownedLink.Domain : ownedLink.Title;
            if (cleanTitle?.Length > 300)
            {
                cleanTitle = cleanTitle[..300];
            }
        }

        if (string.IsNullOrWhiteSpace(cleanContent) && string.IsNullOrWhiteSpace(cleanUrl))
        {
            throw new BadRequestException("Message content or a valid bookmark URL is required.");
        }

        if (cleanContent.Length > 2000)
        {
            throw new BadRequestException("Message content cannot exceed 2000 characters.");
        }

        var message = new DirectMessage
        {
            SenderId = senderId,
            ReceiverId = request.ReceiverId,
            Content = cleanContent,
            SharedLinkId = verifiedLinkId,
            SharedUrl = cleanUrl,
            SharedTitle = cleanTitle,
            IsRead = false,
            CreatedAt = DateTime.UtcNow
        };

        _context.DirectMessages.Add(message);
        await _context.SaveChangesAsync(cancellationToken);

        var sender = await _context.Users
            .AsNoTracking()
            .FirstAsync(u => u.Id == senderId, cancellationToken);

        return MapToDto(message, sender);
    }

    public async Task<int> MarkConversationReadAsync(int userId, int friendId, CancellationToken cancellationToken = default)
    {
        await EnsureFriendsAsync(userId, friendId, cancellationToken);

        var unread = await _context.DirectMessages
            .Where(m => m.SenderId == friendId && m.ReceiverId == userId && !m.IsRead)
            .ToListAsync(cancellationToken);

        if (unread.Count == 0)
        {
            return 0;
        }

        foreach (var msg in unread)
        {
            msg.IsRead = true;
        }

        await _context.SaveChangesAsync(cancellationToken);
        return unread.Count;
    }

    public async Task<int> GetUnreadCountAsync(int userId, CancellationToken cancellationToken = default)
    {
        var friendIds = (await _friendService.GetFriendsAsync(userId, cancellationToken))
            .Select(f => f.Id)
            .ToHashSet();

        if (friendIds.Count == 0)
        {
            return 0;
        }

        return await _context.DirectMessages
            .AsNoTracking()
            .CountAsync(m => m.ReceiverId == userId && !m.IsRead && friendIds.Contains(m.SenderId), cancellationToken);
    }

    private async Task EnsureFriendsAsync(int userId, int friendId, CancellationToken cancellationToken)
    {
        if (userId <= 0 || friendId <= 0 || userId == friendId)
        {
            throw new NotFoundException("Friendship not found or access denied.");
        }

        var areFriends = await _friendService.AreFriendsAsync(userId, friendId, cancellationToken);
        if (!areFriends)
        {
            throw new NotFoundException("You can only exchange direct messages with confirmed friends.");
        }
    }

    private static string? NormalizeSafeHttpUrl(string? rawUrl)
    {
        if (string.IsNullOrWhiteSpace(rawUrl))
        {
            return null;
        }

        var trimmed = rawUrl.Trim();
        if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            throw new BadRequestException("Shared URL must be a valid HTTP or HTTPS link.");
        }

        return uri.AbsoluteUri.Length > 2048 ? uri.AbsoluteUri[..2048] : uri.AbsoluteUri;
    }

    private static DirectMessageDto MapToDto(DirectMessage m, User? senderOverride = null)
    {
        var sender = senderOverride ?? m.Sender;
        return new DirectMessageDto
        {
            Id = m.Id,
            SenderId = m.SenderId,
            ReceiverId = m.ReceiverId,
            SenderUsername = sender?.Username ?? string.Empty,
            SenderName = string.IsNullOrWhiteSpace(sender?.Name) ? (sender?.Username ?? string.Empty) : sender.Name,
            SenderAvatarUrl = sender?.AvatarUrl,
            Content = m.Content,
            SharedLinkId = m.SharedLinkId,
            SharedUrl = m.SharedUrl,
            SharedTitle = m.SharedTitle,
            IsRead = m.IsRead,
            CreatedAt = m.CreatedAt
        };
    }
}
