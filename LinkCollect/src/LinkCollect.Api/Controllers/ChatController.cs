using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using LinkCollect.Api.Hubs;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Application.DTOs.Chat;

namespace LinkCollect.Api.Controllers;

[Authorize]
public class ChatController : BaseApiController
{
    private readonly IChatService _chatService;
    private readonly IHubContext<ChatHub> _hubContext;

    public ChatController(IChatService chatService, IHubContext<ChatHub> hubContext)
    {
        _chatService = chatService;
        _hubContext = hubContext;
    }

    [HttpGet("conversations")]
    public async Task<ActionResult<List<ChatConversationDto>>> GetConversations(CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var conversations = await _chatService.GetConversationsAsync(userId, cancellationToken);
        return Ok(conversations);
    }

    [HttpGet("unread-count")]
    public async Task<ActionResult<UnreadCountDto>> GetUnreadCount(CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var count = await _chatService.GetUnreadCountAsync(userId, cancellationToken);
        return Ok(new UnreadCountDto { Count = count });
    }

    [HttpGet("messages/{friendId:int}")]
    public async Task<ActionResult<List<DirectMessageDto>>> GetMessages(
        int friendId,
        [FromQuery] int take = 50,
        [FromQuery] int? beforeId = null,
        CancellationToken cancellationToken = default)
    {
        var userId = GetUserId();
        var messages = await _chatService.GetMessagesAsync(userId, friendId, take, beforeId, cancellationToken);
        return Ok(messages);
    }

    [HttpPost("messages")]
    public async Task<ActionResult<DirectMessageDto>> SendMessage(
        [FromBody] SendMessageRequestDto request,
        CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var dto = await _chatService.SendMessageAsync(userId, request, cancellationToken);

        await _hubContext.Clients.Group(ChatHub.UserGroup(dto.ReceiverId))
            .SendAsync("ReceiveMessage", dto, cancellationToken);
        await _hubContext.Clients.Group(ChatHub.UserGroup(dto.SenderId))
            .SendAsync("ReceiveMessage", dto, cancellationToken);

        return Created($"/api/chat/messages/{dto.ReceiverId}", dto);
    }

    [HttpPost("messages/{friendId:int}/read")]
    public async Task<ActionResult<UnreadCountDto>> MarkConversationRead(int friendId, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var updatedCount = await _chatService.MarkConversationReadAsync(userId, friendId, cancellationToken);
        if (updatedCount > 0)
        {
            var payload = new { readerId = userId, friendId, updatedCount };
            await _hubContext.Clients.Group(ChatHub.UserGroup(friendId))
                .SendAsync("MessagesRead", payload, cancellationToken);
            await _hubContext.Clients.Group(ChatHub.UserGroup(userId))
                .SendAsync("MessagesRead", payload, cancellationToken);
        }
        return Ok(new UnreadCountDto { Count = updatedCount });
    }
}
