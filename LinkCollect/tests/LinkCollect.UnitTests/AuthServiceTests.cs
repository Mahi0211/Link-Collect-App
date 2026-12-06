using Microsoft.EntityFrameworkCore;
using LinkCollect.Application.Common.Exceptions;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Application.DTOs.Auth;
using LinkCollect.Application.DTOs.Collections;
using LinkCollect.Application.Services;
using LinkCollect.Domain.Entities;
using LinkCollect.Infrastructure.Data;

namespace LinkCollect.UnitTests;

// Mock PasswordHasher
public class FakePasswordHasher : IPasswordHasher
{
    public string HashPassword(string password) => $"hashed_{password}";
    public bool VerifyPassword(string password, string passwordHash) => passwordHash == $"hashed_{password}";
}

// Mock TokenService
public class FakeTokenService : ITokenService
{
    public string GenerateJwtToken(User user) => $"fake_jwt_token_for_{user.Username}";
}

public class AuthServiceTests
{
    private ApplicationDbContext CreateDbContext(string dbName)
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(databaseName: dbName)
            .Options;
        return new ApplicationDbContext(options);
    }

    [Fact]
    public async Task RegisterAsync_ValidRequest_CreatesUserAndReturnsToken()
    {
        // Arrange
        using var context = CreateDbContext(nameof(RegisterAsync_ValidRequest_CreatesUserAndReturnsToken));
        var hasher = new FakePasswordHasher();
        var tokenService = new FakeTokenService();
        var authService = new AuthService(context, hasher, tokenService);

        var request = new RegisterRequestDto
        {
            Email = "test@example.com",
            Username = "testuser",
            Name = "Test User",
            Password = "Password123"
        };

        // Act
        var result = await authService.RegisterAsync(request);

        // Assert
        Assert.NotNull(result);
        Assert.Equal("test@example.com", result.User.Email);
        Assert.Equal("testuser", result.User.Username);
        Assert.StartsWith("fake_jwt_token", result.Token);

        var savedUser = await context.Users.FirstOrDefaultAsync(u => u.Email == "test@example.com");
        Assert.NotNull(savedUser);
        Assert.Equal("hashed_Password123", savedUser.PasswordHash);
    }

    [Fact]
    public async Task RegisterAsync_DuplicateEmail_ThrowsBadRequestException()
    {
        // Arrange
        using var context = CreateDbContext(nameof(RegisterAsync_DuplicateEmail_ThrowsBadRequestException));
        var hasher = new FakePasswordHasher();
        var tokenService = new FakeTokenService();
        var authService = new AuthService(context, hasher, tokenService);

        context.Users.Add(new User
        {
            Email = "duplicate@example.com",
            Username = "user1",
            PasswordHash = "hash"
        });
        await context.SaveChangesAsync();

        var request = new RegisterRequestDto
        {
            Email = "duplicate@example.com",
            Username = "user2",
            Password = "Password123"
        };

        // Act & Assert
        await Assert.ThrowsAsync<BadRequestException>(() => authService.RegisterAsync(request));
    }

    [Fact]
    public async Task LoginAsync_ValidCredentials_ReturnsToken()
    {
        // Arrange
        using var context = CreateDbContext(nameof(LoginAsync_ValidCredentials_ReturnsToken));
        var hasher = new FakePasswordHasher();
        var tokenService = new FakeTokenService();
        var authService = new AuthService(context, hasher, tokenService);

        context.Users.Add(new User
        {
            Email = "login@example.com",
            Username = "loginuser",
            PasswordHash = hasher.HashPassword("MySecretPass")
        });
        await context.SaveChangesAsync();

        var request = new LoginRequestDto
        {
            Identifier = "login@example.com",
            Password = "MySecretPass"
        };

        // Act
        var result = await authService.LoginAsync(request);

        // Assert
        Assert.NotNull(result);
        Assert.Equal("loginuser", result.User.Username);
        Assert.NotEmpty(result.Token);
    }

    [Fact]
    public async Task LoginAsync_InvalidPassword_ThrowsUnauthorizedException()
    {
        // Arrange
        using var context = CreateDbContext(nameof(LoginAsync_InvalidPassword_ThrowsUnauthorizedException));
        var hasher = new FakePasswordHasher();
        var tokenService = new FakeTokenService();
        var authService = new AuthService(context, hasher, tokenService);

        context.Users.Add(new User
        {
            Email = "login@example.com",
            Username = "loginuser",
            PasswordHash = hasher.HashPassword("CorrectPass")
        });
        await context.SaveChangesAsync();

        var request = new LoginRequestDto
        {
            Identifier = "login@example.com",
            Password = "WrongPassword"
        };

        // Act & Assert
        await Assert.ThrowsAsync<UnauthorizedException>(() => authService.LoginAsync(request));
    }

    [Fact]
    public async Task RegisterAsync_PasswordWithoutDigitOrSymbol_ThrowsBadRequestException()
    {
        using var context = CreateDbContext(nameof(RegisterAsync_PasswordWithoutDigitOrSymbol_ThrowsBadRequestException));
        var authService = new AuthService(context, new FakePasswordHasher(), new FakeTokenService());

        var request = new RegisterRequestDto
        {
            Email = "weakpass@example.com",
            Name = "Weak Pass",
            Password = "OnlyLettersPassword"
        };

        await Assert.ThrowsAsync<BadRequestException>(() => authService.RegisterAsync(request));
    }

    [Fact]
    public async Task DeleteAccountAsync_ValidPassword_RemovesUserAndOwnedDataOnly()
    {
        using var context = CreateDbContext(nameof(DeleteAccountAsync_ValidPassword_RemovesUserAndOwnedDataOnly));
        var hasher = new FakePasswordHasher();
        var authService = new AuthService(context, hasher, new FakeTokenService());

        var targetUser = new User
        {
            Id = 10,
            Email = "victim@example.com",
            Username = "victim",
            Name = "Victim User",
            PasswordHash = hasher.HashPassword("StrongPass1!")
        };
        var otherUser = new User
        {
            Id = 20,
            Email = "keepme@example.com",
            Username = "keepme",
            Name = "Keep User",
            PasswordHash = hasher.HashPassword("OtherPass1!")
        };
        context.Users.AddRange(targetUser, otherUser);

        var targetCol = new Collection { Id = 100, UserId = 10, Name = "Target Col", IsPublic = true, ShareSlug = "target-slug" };
        var otherCol = new Collection { Id = 200, UserId = 20, Name = "Other Col", IsPublic = true, ShareSlug = "other-slug" };
        context.Collections.AddRange(targetCol, otherCol);

        var targetTag = new Tag { Id = 1, UserId = 10, Name = "targettag" };
        var otherTag = new Tag { Id = 2, UserId = 20, Name = "othertag" };
        context.Tags.AddRange(targetTag, otherTag);

        var targetLink = new LinkItem { Id = 1000, UserId = 10, CollectionId = 100, Url = "https://example.com/a", Title = "A", Domain = "example.com" };
        var otherLink = new LinkItem { Id = 2000, UserId = 20, CollectionId = 200, Url = "https://example.com/b", Title = "B", Domain = "example.com" };
        context.Links.AddRange(targetLink, otherLink);

        context.LinkTags.AddRange(
            new LinkTag { LinkItemId = 1000, TagId = 1 },
            new LinkTag { LinkItemId = 2000, TagId = 2 }
        );
        context.Friendships.Add(new Friendship { Id = 1, User1Id = 10, User2Id = 20 });
        context.FriendRequests.Add(new FriendRequest { Id = 1, SenderId = 10, ReceiverId = 20, Status = "Accepted" });
        context.CollectionRatings.AddRange(
            new CollectionRating { Id = 1, CollectionId = 100, UserId = 20, Score = 5 },
            new CollectionRating { Id = 2, CollectionId = 200, UserId = 10, Score = 4 }
        );
        await context.SaveChangesAsync();

        await authService.DeleteAccountAsync(10, new DeleteAccountRequestDto
        {
            Password = "StrongPass1!",
            ConfirmText = "DELETE"
        });

        Assert.Null(await context.Users.FindAsync(10));
        Assert.NotNull(await context.Users.FindAsync(20));
        Assert.Empty(await context.Collections.Where(c => c.UserId == 10).ToListAsync());
        Assert.Empty(await context.Links.Where(l => l.UserId == 10).ToListAsync());
        Assert.Empty(await context.Tags.Where(t => t.UserId == 10).ToListAsync());
        Assert.Empty(await context.LinkTags.Where(lt => lt.LinkItemId == 1000).ToListAsync());
        Assert.Empty(await context.Friendships.ToListAsync());
        Assert.Empty(await context.FriendRequests.ToListAsync());
        Assert.Empty(await context.CollectionRatings.ToListAsync());

        Assert.Single(await context.Collections.Where(c => c.UserId == 20).ToListAsync());
        Assert.Single(await context.Links.Where(l => l.UserId == 20).ToListAsync());
        Assert.Single(await context.LinkTags.Where(lt => lt.LinkItemId == 2000).ToListAsync());
    }

    [Fact]
    public async Task DeleteAccountAsync_WrongPassword_ThrowsBadRequestAndKeepsUser()
    {
        using var context = CreateDbContext(nameof(DeleteAccountAsync_WrongPassword_ThrowsBadRequestAndKeepsUser));
        var hasher = new FakePasswordHasher();
        var authService = new AuthService(context, hasher, new FakeTokenService());

        context.Users.Add(new User
        {
            Id = 5,
            Email = "user@example.com",
            Username = "user5",
            Name = "User 5",
            PasswordHash = hasher.HashPassword("CorrectPass1!")
        });
        await context.SaveChangesAsync();

        await Assert.ThrowsAsync<BadRequestException>(() =>
            authService.DeleteAccountAsync(5, new DeleteAccountRequestDto
            {
                Password = "WrongPassword!",
                ConfirmText = "DELETE"
            }));

        Assert.NotNull(await context.Users.FindAsync(5));
    }

    [Fact]
    public async Task DeleteAccountAsync_InvalidConfirmText_ThrowsBadRequest()
    {
        using var context = CreateDbContext(nameof(DeleteAccountAsync_InvalidConfirmText_ThrowsBadRequest));
        var hasher = new FakePasswordHasher();
        var authService = new AuthService(context, hasher, new FakeTokenService());

        context.Users.Add(new User
        {
            Id = 6,
            Email = "user6@example.com",
            Username = "user6",
            Name = "User 6",
            PasswordHash = hasher.HashPassword("CorrectPass1!")
        });
        await context.SaveChangesAsync();

        await Assert.ThrowsAsync<BadRequestException>(() =>
            authService.DeleteAccountAsync(6, new DeleteAccountRequestDto
            {
                Password = "CorrectPass1!",
                ConfirmText = "NOPE"
            }));

        Assert.NotNull(await context.Users.FindAsync(6));
    }

    [Fact]
    public async Task UpdateUserProfileAsync_BlocksUnsafeMediaOrOversizedPayloadsAndMalformedJson()
    {
        using var context = CreateDbContext(nameof(UpdateUserProfileAsync_BlocksUnsafeMediaOrOversizedPayloadsAndMalformedJson));
        var hasher = new FakePasswordHasher();
        var authService = new AuthService(context, hasher, new FakeTokenService());

        context.Users.Add(new User
        {
            Id = 7,
            Email = "prof@example.com",
            Username = "prof7",
            Name = "Prof 7",
            PasswordHash = hasher.HashPassword("CorrectPass1!")
        });
        await context.SaveChangesAsync();

        // Reject SVG script-capable data URI
        await Assert.ThrowsAsync<BadRequestException>(() =>
            authService.UpdateUserProfileAsync(7, new UpdateUserProfileDto
            {
                Name = "Prof 7",
                AvatarUrl = "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="
            }));

        // Reject javascript: scheme
        await Assert.ThrowsAsync<BadRequestException>(() =>
            authService.UpdateUserProfileAsync(7, new UpdateUserProfileDto
            {
                Name = "Prof 7",
                CoverUrl = "javascript:alert(1)"
            }));

        // Reject malformed JSON for social links
        await Assert.ThrowsAsync<BadRequestException>(() =>
            authService.UpdateUserProfileAsync(7, new UpdateUserProfileDto
            {
                Name = "Prof 7",
                SocialLinksJson = "{bad json"
            }));

        // Accept valid bitmap data URI + valid JSON
        var updated = await authService.UpdateUserProfileAsync(7, new UpdateUserProfileDto
        {
            Name = "Prof Seven",
            AvatarUrl = "data:image/png;base64,iVBORw0KGgo=",
            SocialLinksJson = "{\"github\":\"prof7\"}"
        });
        Assert.Equal("Prof Seven", updated.Name);
        Assert.Equal("{\"github\":\"prof7\"}", updated.SocialLinksJson);
    }

    [Fact]
    public async Task ChangePasswordAndRevokeSessions_IncrementsTokenVersionAndRotatesToken()
    {
        using var context = CreateDbContext(nameof(ChangePasswordAndRevokeSessions_IncrementsTokenVersionAndRotatesToken));
        var hasher = new FakePasswordHasher();
        var authService = new AuthService(context, hasher, new FakeTokenService());

        context.Users.Add(new User
        {
            Id = 8,
            Email = "pwdrot@example.com",
            Username = "pwdrot8",
            Name = "Pwd Rot",
            PasswordHash = hasher.HashPassword("StartPass1!"),
            TokenVersion = 1
        });
        await context.SaveChangesAsync();

        // Wrong current password throws
        await Assert.ThrowsAsync<BadRequestException>(() =>
            authService.ChangePasswordAsync(8, new ChangePasswordRequestDto
            {
                CurrentPassword = "WrongPass1!",
                NewPassword = "NextStrong1!"
            }));

        // Same password throws
        await Assert.ThrowsAsync<BadRequestException>(() =>
            authService.ChangePasswordAsync(8, new ChangePasswordRequestDto
            {
                CurrentPassword = "StartPass1!",
                NewPassword = "StartPass1!"
            }));

        // Valid change bumps TokenVersion from 1 -> 2
        var changed = await authService.ChangePasswordAsync(8, new ChangePasswordRequestDto
        {
            CurrentPassword = "StartPass1!",
            NewPassword = "NextStrong1!"
        });
        Assert.NotNull(changed.Token);
        var entityAfterPwd = await context.Users.FindAsync(8);
        Assert.Equal(2, entityAfterPwd!.TokenVersion);
        Assert.True(hasher.VerifyPassword("NextStrong1!", entityAfterPwd.PasswordHash));

        // RevokeAllSessions bumps 2 -> 3
        await authService.RevokeAllSessionsAsync(8);
        Assert.Equal(3, (await context.Users.FindAsync(8))!.TokenVersion);
    }
}

public class CollectionServiceTests
{
    private ApplicationDbContext CreateDbContext(string dbName)
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(databaseName: dbName)
            .Options;
        return new ApplicationDbContext(options);
    }

    [Fact]
    public async Task CreateCollectionAsync_ValidName_CreatesSuccessfully()
    {
        // Arrange
        using var context = CreateDbContext(nameof(CreateCollectionAsync_ValidName_CreatesSuccessfully));
        var service = new CollectionService(context);

        var request = new CreateCollectionDto { CollectionName = "Dev Articles" };

        // Act
        var result = await service.CreateCollectionAsync(1, request);

        // Assert
        Assert.NotNull(result);
        Assert.Equal("Dev Articles", result.CollectionName);
        Assert.Equal(0, result.TotalLinks);

        var inDb = await context.Collections.FirstOrDefaultAsync(c => c.Name == "Dev Articles" && c.UserId == 1);
        Assert.NotNull(inDb);
    }

    [Fact]
    public async Task CreateCollectionAsync_DuplicateName_ThrowsBadRequestException()
    {
        // Arrange
        using var context = CreateDbContext(nameof(CreateCollectionAsync_DuplicateName_ThrowsBadRequestException));
        var service = new CollectionService(context);

        context.Collections.Add(new Collection { UserId = 1, Name = "Existing" });
        await context.SaveChangesAsync();

        var request = new CreateCollectionDto { CollectionName = "Existing" };

        // Act & Assert
        await Assert.ThrowsAsync<BadRequestException>(() => service.CreateCollectionAsync(1, request));
    }
}
