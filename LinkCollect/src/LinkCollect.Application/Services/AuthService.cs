using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using LinkCollect.Application.Common.Exceptions;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Application.DTOs.Auth;
using LinkCollect.Domain.Entities;

namespace LinkCollect.Application.Services;

public class AuthService : IAuthService
{
    private readonly IApplicationDbContext _context;
    private readonly IPasswordHasher _passwordHasher;
    private readonly ITokenService _tokenService;
    private readonly IMemoryCache? _memoryCache;

    public AuthService(
        IApplicationDbContext context,
        IPasswordHasher passwordHasher,
        ITokenService tokenService,
        IMemoryCache? memoryCache = null)
    {
        _context = context;
        _passwordHasher = passwordHasher;
        _tokenService = tokenService;
        _memoryCache = memoryCache;
    }

    public async Task<AuthResponseDto> RegisterAsync(RegisterRequestDto request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Email))
        {
            throw new BadRequestException("Email is required.");
        }

        var emailLower = request.Email.Trim().ToLowerInvariant();

        var emailExists = await _context.Users
            .AnyAsync(u => u.Email.ToLower() == emailLower, cancellationToken);

        if (emailExists)
        {
            throw new BadRequestException("An account with this email address already exists.");
        }

        // Server-side password complexity verification
        ValidatePasswordStrength(request.Password);

        // Derive or validate unique username
        string resolvedUsername;
        if (!string.IsNullOrWhiteSpace(request.Username))
        {
            resolvedUsername = request.Username.Trim();
            var usernameLower = resolvedUsername.ToLowerInvariant();
            var usernameExists = await _context.Users
                .AnyAsync(u => u.Username.ToLower() == usernameLower, cancellationToken);

            if (usernameExists)
            {
                throw new BadRequestException("This username is already taken. Please choose another one.");
            }
        }
        else
        {
            var baseName = !string.IsNullOrWhiteSpace(request.Name)
                ? request.Name.Trim()
                : emailLower.Split('@')[0];

            var sanitized = new string(baseName.Where(c => char.IsLetterOrDigit(c) || c == '_').ToArray()).ToLowerInvariant();
            if (string.IsNullOrWhiteSpace(sanitized))
            {
                sanitized = "user";
            }

            resolvedUsername = sanitized;
            int attempt = 0;
            var rnd = new Random();
            while (await _context.Users.AnyAsync(u => u.Username.ToLower() == resolvedUsername.ToLower(), cancellationToken))
            {
                attempt++;
                resolvedUsername = $"{sanitized}_{rnd.Next(1000, 9999)}";
                if (attempt > 10)
                {
                    resolvedUsername = $"{sanitized}_{Guid.NewGuid().ToString("N")[..6]}";
                    break;
                }
            }
        }

        var resolvedName = !string.IsNullOrWhiteSpace(request.Name) ? request.Name.Trim() : resolvedUsername;

        var user = new User
        {
            Email = emailLower,
            Username = resolvedUsername,
            Name = resolvedName,
            PasswordHash = _passwordHasher.HashPassword(request.Password),
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        _context.Users.Add(user);
        await _context.SaveChangesAsync(cancellationToken);

        var token = _tokenService.GenerateJwtToken(user);

        return new AuthResponseDto
        {
            Token = token,
            User = new UserDto
            {
                Id = user.Id,
                Email = user.Email,
                Username = user.Username,
                Name = user.Name,
                RoleTitle = user.RoleTitle,
                Location = user.Location,
                Bio = user.Bio,
                AvatarUrl = user.AvatarUrl,
                CoverUrl = user.CoverUrl,
                SocialLinksJson = user.SocialLinksJson,
                TotalCollections = 0,
                TotalLinks = 0
            }
        };
    }

    public async Task<AuthResponseDto> LoginAsync(LoginRequestDto request, CancellationToken cancellationToken = default)
    {
        var identifier = request.Identifier.Trim().ToLowerInvariant();
        var identifierNoSpace = identifier.Replace(" ", "");

        var user = await _context.Users
            .FirstOrDefaultAsync(u => 
                u.Email.ToLower() == identifier || 
                u.Username.ToLower() == identifier || 
                u.Username.Replace(" ", "").ToLower() == identifierNoSpace, 
                cancellationToken);

        if (user == null || !_passwordHasher.VerifyPassword(request.Password, user.PasswordHash))
        {
            throw new UnauthorizedException("Invalid email/username or password.");
        }

        var token = _tokenService.GenerateJwtToken(user);

        return new AuthResponseDto
        {
            Token = token,
            User = new UserDto
            {
                Id = user.Id,
                Email = user.Email,
                Username = user.Username,
                Name = user.Name,
                RoleTitle = user.RoleTitle,
                Location = user.Location,
                Bio = user.Bio,
                AvatarUrl = user.AvatarUrl,
                CoverUrl = user.CoverUrl,
                SocialLinksJson = user.SocialLinksJson,
                TotalCollections = 0,
                TotalLinks = 0
            }
        };
    }

    public async Task<UserDto> GetCurrentUserAsync(int userId, CancellationToken cancellationToken = default)
    {
        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);

        if (user == null)
        {
            throw new NotFoundException("User not found.");
        }

        var totalCollections = await _context.Collections.CountAsync(c => c.UserId == userId, cancellationToken);
        var totalLinks = await _context.Links.CountAsync(l => l.UserId == userId && !l.IsDeleted, cancellationToken);

        return new UserDto
        {
            Id = user.Id,
            Email = user.Email,
            Username = user.Username,
            Name = user.Name,
            RoleTitle = user.RoleTitle,
            Location = user.Location,
            Bio = user.Bio,
            AvatarUrl = user.AvatarUrl,
            CoverUrl = user.CoverUrl,
            SocialLinksJson = user.SocialLinksJson,
            TotalCollections = totalCollections,
            TotalLinks = totalLinks
        };
    }

    public async Task<UserDto> UpdateUserProfileAsync(int userId, UpdateUserProfileDto request, CancellationToken cancellationToken = default)
    {
        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);

        if (user == null)
        {
            throw new NotFoundException("User not found.");
        }

        if (string.IsNullOrWhiteSpace(request.Name))
        {
            throw new BadRequestException("Full Name cannot be empty.");
        }

        // If username is being changed, check uniqueness against other users
        if (!string.IsNullOrWhiteSpace(request.Username))
        {
            var trimmedUsername = request.Username.Trim();
            if (!string.Equals(trimmedUsername, user.Username, StringComparison.OrdinalIgnoreCase))
            {
                var usernameLower = trimmedUsername.ToLowerInvariant();
                var isTaken = await _context.Users
                    .AnyAsync(u => u.Id != userId && u.Username.ToLower() == usernameLower, cancellationToken);

                if (isTaken)
                {
                    throw new BadRequestException($"Username '@{trimmedUsername}' is already taken. Please choose another.");
                }
                user.Username = trimmedUsername;
            }
        }

        user.Name = request.Name.Trim();
        user.RoleTitle = request.RoleTitle?.Trim();
        user.Location = request.Location?.Trim();
        user.Bio = request.Bio?.Trim();
        user.AvatarUrl = SanitizeProfileMediaUrl(request.AvatarUrl, "Avatar image");
        user.CoverUrl = SanitizeProfileMediaUrl(request.CoverUrl, "Cover image");
        user.SocialLinksJson = SanitizeSocialLinksJson(request.SocialLinksJson);
        user.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync(cancellationToken);

        var totalCollections = await _context.Collections.CountAsync(c => c.UserId == userId, cancellationToken);
        var totalLinks = await _context.Links.CountAsync(l => l.UserId == userId && !l.IsDeleted, cancellationToken);

        return new UserDto
        {
            Id = user.Id,
            Email = user.Email,
            Username = user.Username,
            Name = user.Name,
            RoleTitle = user.RoleTitle,
            Location = user.Location,
            Bio = user.Bio,
            AvatarUrl = user.AvatarUrl,
            CoverUrl = user.CoverUrl,
            SocialLinksJson = user.SocialLinksJson,
            TotalCollections = totalCollections,
            TotalLinks = totalLinks
        };
    }

    private const int MaxProfileMediaStringLength = 1_500_000;
    private const int MaxSocialJsonLength = 16_384;

    private static string? SanitizeProfileMediaUrl(string? rawValue, string fieldName)
    {
        if (string.IsNullOrWhiteSpace(rawValue)) return null;
        var trimmed = rawValue.Trim();

        if (trimmed.Length > MaxProfileMediaStringLength)
        {
            throw new BadRequestException($"{fieldName} exceeds the maximum allowed size.");
        }

        if (trimmed.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase))
        {
            var isAllowedBitmapDataUri =
                trimmed.StartsWith("data:image/png;base64,", StringComparison.OrdinalIgnoreCase) ||
                trimmed.StartsWith("data:image/jpeg;base64,", StringComparison.OrdinalIgnoreCase) ||
                trimmed.StartsWith("data:image/jpg;base64,", StringComparison.OrdinalIgnoreCase) ||
                trimmed.StartsWith("data:image/webp;base64,", StringComparison.OrdinalIgnoreCase) ||
                trimmed.StartsWith("data:image/gif;base64,", StringComparison.OrdinalIgnoreCase);

            if (!isAllowedBitmapDataUri)
            {
                throw new BadRequestException($"{fieldName} must be a valid PNG, JPEG, WebP, or GIF image.");
            }
            return trimmed;
        }

        if (trimmed.Length <= 2048 &&
            Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) &&
            (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
        {
            return trimmed;
        }

        throw new BadRequestException($"{fieldName} must use http(s) or a valid image data URI.");
    }

    private static string? SanitizeSocialLinksJson(string? rawJson)
    {
        if (string.IsNullOrWhiteSpace(rawJson)) return null;
        var trimmed = rawJson.Trim();
        if (trimmed.Length > MaxSocialJsonLength)
        {
            throw new BadRequestException("Social links JSON exceeds maximum allowed size.");
        }

        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(trimmed);
            var kind = doc.RootElement.ValueKind;
            if (kind != System.Text.Json.JsonValueKind.Object && kind != System.Text.Json.JsonValueKind.Array)
            {
                throw new BadRequestException("Social links JSON must be an object or array.");
            }
        }
        catch (System.Text.Json.JsonException)
        {
            throw new BadRequestException("Invalid social links JSON format.");
        }

        return trimmed;
    }

    public async Task<bool> CheckUsernameAvailabilityAsync(string username, int? currentUserId = null, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(username)) return false;
        var lower = username.Trim().ToLowerInvariant();
        var exists = await _context.Users
            .AnyAsync(u => (!currentUserId.HasValue || u.Id != currentUserId.Value) && u.Username.ToLower() == lower, cancellationToken);
        return !exists;
    }

    public async Task<AuthResponseDto> ChangePasswordAsync(int userId, ChangePasswordRequestDto request, CancellationToken cancellationToken = default)
    {
        if (request == null || string.IsNullOrWhiteSpace(request.CurrentPassword))
        {
            throw new BadRequestException("Current password is required.");
        }

        ValidatePasswordStrength(request.NewPassword);

        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);

        if (user == null)
        {
            throw new NotFoundException("User not found.");
        }

        if (!_passwordHasher.VerifyPassword(request.CurrentPassword, user.PasswordHash))
        {
            throw new BadRequestException("Current password is incorrect.");
        }

        if (_passwordHasher.VerifyPassword(request.NewPassword, user.PasswordHash))
        {
            throw new BadRequestException("New password must be different from your current password.");
        }

        user.PasswordHash = _passwordHasher.HashPassword(request.NewPassword);
        user.TokenVersion += 1;
        user.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync(cancellationToken);
        InvalidateCachedTokenVersion(userId);

        var totalCollections = await _context.Collections.CountAsync(c => c.UserId == userId, cancellationToken);
        var totalLinks = await _context.Links.CountAsync(l => l.UserId == userId && !l.IsDeleted, cancellationToken);

        return new AuthResponseDto
        {
            Token = _tokenService.GenerateJwtToken(user),
            User = MapUserDto(user, totalCollections, totalLinks)
        };
    }

    public async Task RevokeAllSessionsAsync(int userId, CancellationToken cancellationToken = default)
    {
        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);

        if (user == null)
        {
            throw new NotFoundException("User not found.");
        }

        user.TokenVersion += 1;
        user.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync(cancellationToken);
        InvalidateCachedTokenVersion(userId);
    }

    private static void ValidatePasswordStrength(string? password)
    {
        if (string.IsNullOrWhiteSpace(password) || password.Length < 8)
        {
            throw new BadRequestException("Password must be at least 8 characters long.");
        }

        bool hasLetter = password.Any(char.IsLetter);
        bool hasDigit = password.Any(char.IsDigit);
        bool hasSpecial = password.Any(ch => !char.IsLetterOrDigit(ch));

        if (!hasLetter || (!hasDigit && !hasSpecial))
        {
            throw new BadRequestException("Password must contain letters and at least one number or special character.");
        }
    }

    private static UserDto MapUserDto(User user, int totalCollections, int totalLinks) => new()
    {
        Id = user.Id,
        Email = user.Email,
        Username = user.Username,
        Name = user.Name,
        RoleTitle = user.RoleTitle,
        Location = user.Location,
        Bio = user.Bio,
        AvatarUrl = user.AvatarUrl,
        CoverUrl = user.CoverUrl,
        SocialLinksJson = user.SocialLinksJson,
        TotalCollections = totalCollections,
        TotalLinks = totalLinks
    };

    private void InvalidateCachedTokenVersion(int userId)
    {
        _memoryCache?.Remove($"auth:tv:{userId}");
    }

    public async Task DeleteAccountAsync(int userId, DeleteAccountRequestDto request, CancellationToken cancellationToken = default)
    {
        if (request == null || string.IsNullOrWhiteSpace(request.Password))
        {
            throw new BadRequestException("Current password is required to delete your account.");
        }

        if (request.ConfirmText != null &&
            !string.Equals(request.ConfirmText.Trim(), "DELETE", StringComparison.OrdinalIgnoreCase))
        {
            throw new BadRequestException("Confirmation phrase must match 'DELETE'.");
        }

        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);

        if (user == null)
        {
            throw new NotFoundException("User not found.");
        }

        if (!_passwordHasher.VerifyPassword(request.Password, user.PasswordHash))
        {
            throw new BadRequestException("Current password is incorrect.");
        }

        var userLinks = await _context.Links
            .Where(l => l.UserId == userId)
            .ToListAsync(cancellationToken);
        var userLinkIds = userLinks.Select(l => l.Id).ToList();

        var userCollections = await _context.Collections
            .Where(c => c.UserId == userId)
            .ToListAsync(cancellationToken);
        var userCollectionIds = userCollections.Select(c => c.Id).ToList();

        var userTags = await _context.Tags
            .Where(t => t.UserId == userId)
            .ToListAsync(cancellationToken);
        var userTagIds = userTags.Select(t => t.Id).ToList();

        if (userLinkIds.Count > 0 || userTagIds.Count > 0)
        {
            var linkTags = await _context.LinkTags
                .Where(lt => userLinkIds.Contains(lt.LinkItemId) || userTagIds.Contains(lt.TagId))
                .ToListAsync(cancellationToken);
            if (linkTags.Count > 0)
            {
                _context.LinkTags.RemoveRange(linkTags);
            }
        }

        var ratings = await _context.CollectionRatings
            .Where(r => r.UserId == userId || userCollectionIds.Contains(r.CollectionId))
            .ToListAsync(cancellationToken);
        if (ratings.Count > 0)
        {
            _context.CollectionRatings.RemoveRange(ratings);
        }

        var friendRequests = await _context.FriendRequests
            .Where(fr => fr.SenderId == userId || fr.ReceiverId == userId)
            .ToListAsync(cancellationToken);
        if (friendRequests.Count > 0)
        {
            _context.FriendRequests.RemoveRange(friendRequests);
        }

        var friendships = await _context.Friendships
            .Where(f => f.User1Id == userId || f.User2Id == userId)
            .ToListAsync(cancellationToken);
        if (friendships.Count > 0)
        {
            _context.Friendships.RemoveRange(friendships);
        }

        if (userLinks.Count > 0) _context.Links.RemoveRange(userLinks);
        if (userTags.Count > 0) _context.Tags.RemoveRange(userTags);
        if (userCollections.Count > 0) _context.Collections.RemoveRange(userCollections);

        _context.Users.Remove(user);
        await _context.SaveChangesAsync(cancellationToken);
        InvalidateCachedTokenVersion(userId);
    }
}
