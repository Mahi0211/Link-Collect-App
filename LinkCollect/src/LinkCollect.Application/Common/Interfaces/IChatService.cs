using LinkCollect.Application.DTOs.Chat;

namespace LinkCollect.Application.Common.Interfaces;

public interface IChatService
{
    Task<List<ChatConversationDto>> GetConversationsAsync(int userId, CancellationToken cancellationToken = default);
    Task<List<DirectMessageDto>> GetMessagesAsync(int userId, int friendId, int take = 50, int? beforeId = null, CancellationToken cancellationToken = default);
    Task<DirectMessageDto> SendMessageAsync(int senderId, SendMessageRequestDto request, CancellationToken cancellationToken = default);
    Task<int> MarkConversationReadAsync(int userId, int friendId, CancellationToken cancellationToken = default);
    Task<int> GetUnreadCountAsync(int userId, CancellationToken cancellationToken = default);
}
