using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using LinkCollect.Application.Common.Exceptions;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Application.DTOs.Chat;

namespace LinkCollect.Api.Hubs;

[Authorize]
public class ChatHub : Hub
{
    private readonly IChatService _chatService;
    private readonly IFriendService _friendService;

    public ChatHub(IChatService chatService, IFriendService friendService)
    {
        _chatService = chatService;
        _friendService = friendService;
    }

    public static string UserGroup(int userId) => $"user:{userId}";

    public override async Task OnConnectedAsync()
    {
        var userId = GetAuthenticatedUserId();
        await Groups.AddToGroupAsync(Context.ConnectionId, UserGroup(userId));
        await base.OnConnectedAsync();
    }

    public async Task<DirectMessageDto> SendMessage(SendMessageRequestDto request)
    {
        var senderId = GetAuthenticatedUserId();
        try
        {
            var dto = await _chatService.SendMessageAsync(senderId, request, Context.ConnectionAborted);
            await Clients.Group(UserGroup(dto.ReceiverId)).SendAsync("ReceiveMessage", dto, Context.ConnectionAborted);
            await Clients.Group(UserGroup(dto.SenderId)).SendAsync("ReceiveMessage", dto, Context.ConnectionAborted);
            return dto;
        }
        catch (Exception ex) when (ex is BadRequestException or NotFoundException)
        {
            throw new HubException(ex.Message);
        }
    }

    public async Task<int> MarkAsRead(int friendId)
    {
        var userId = GetAuthenticatedUserId();
        try
        {
            var updatedCount = await _chatService.MarkConversationReadAsync(userId, friendId, Context.ConnectionAborted);
            if (updatedCount > 0)
            {
                var payload = new { readerId = userId, friendId, updatedCount };
                await Clients.Group(UserGroup(friendId)).SendAsync("MessagesRead", payload, Context.ConnectionAborted);
                await Clients.Group(UserGroup(userId)).SendAsync("MessagesRead", payload, Context.ConnectionAborted);
            }
            return updatedCount;
        }
        catch (Exception ex) when (ex is BadRequestException or NotFoundException)
        {
            throw new HubException(ex.Message);
        }
    }

    public async Task SendTyping(int friendId, bool isTyping)
    {
        var userId = GetAuthenticatedUserId();
        if (userId == friendId) return;

        var areFriends = await _friendService.AreFriendsAsync(userId, friendId, Context.ConnectionAborted);
        if (!areFriends) return;

        await Clients.Group(UserGroup(friendId)).SendAsync("UserTyping", new { userId, isTyping }, Context.ConnectionAborted);
    }

    private int GetAuthenticatedUserId()
    {
        var claim = Context.User?.FindFirstValue(ClaimTypes.NameIdentifier) ??
                    Context.User?.FindFirst("nameid")?.Value;
        if (!int.TryParse(claim, out var userId) || userId <= 0)
        {
            throw new HubException("Unauthorized chat session.");
        }
        return userId;
    }
}
