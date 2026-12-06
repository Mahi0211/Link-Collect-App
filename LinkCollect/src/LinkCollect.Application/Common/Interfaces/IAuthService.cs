using LinkCollect.Application.DTOs.Auth;

namespace LinkCollect.Application.Common.Interfaces;

public interface IAuthService
{
    Task<AuthResponseDto> RegisterAsync(RegisterRequestDto request, CancellationToken cancellationToken = default);
    Task<AuthResponseDto> LoginAsync(LoginRequestDto request, CancellationToken cancellationToken = default);
    Task<UserDto> GetCurrentUserAsync(int userId, CancellationToken cancellationToken = default);
    Task<UserDto> UpdateUserProfileAsync(int userId, UpdateUserProfileDto request, CancellationToken cancellationToken = default);
    Task<bool> CheckUsernameAvailabilityAsync(string username, int? currentUserId = null, CancellationToken cancellationToken = default);
    Task<AuthResponseDto> ChangePasswordAsync(int userId, ChangePasswordRequestDto request, CancellationToken cancellationToken = default);
    Task RevokeAllSessionsAsync(int userId, CancellationToken cancellationToken = default);
    Task DeleteAccountAsync(int userId, DeleteAccountRequestDto request, CancellationToken cancellationToken = default);
}
