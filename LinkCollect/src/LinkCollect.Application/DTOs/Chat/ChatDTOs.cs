using System.ComponentModel.DataAnnotations;

namespace LinkCollect.Application.DTOs.Chat;

public class DirectMessageDto
{
    public int Id { get; set; }
    public int SenderId { get; set; }
    public int ReceiverId { get; set; }
    public string SenderUsername { get; set; } = string.Empty;
    public string SenderName { get; set; } = string.Empty;
    public string? SenderAvatarUrl { get; set; }
    public string Content { get; set; } = string.Empty;
    public int? SharedLinkId { get; set; }
    public string? SharedUrl { get; set; }
    public string? SharedTitle { get; set; }
    public bool IsRead { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class SendMessageRequestDto
{
    [Required]
    public int ReceiverId { get; set; }

    [MaxLength(2000)]
    public string Content { get; set; } = string.Empty;

    public int? SharedLinkId { get; set; }

    [MaxLength(2048)]
    public string? SharedUrl { get; set; }

    [MaxLength(300)]
    public string? SharedTitle { get; set; }
}

public class ChatConversationDto
{
    public int FriendId { get; set; }
    public string Username { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? AvatarUrl { get; set; }
    public int UnreadCount { get; set; }
    public string? LastMessage { get; set; }
    public DateTime? LastMessageAt { get; set; }
    public int? LastSenderId { get; set; }
}

public class UnreadCountDto
{
    public int Count { get; set; }
}
