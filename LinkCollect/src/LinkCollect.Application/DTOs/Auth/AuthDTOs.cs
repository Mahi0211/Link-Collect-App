using System.ComponentModel.DataAnnotations;

namespace LinkCollect.Application.DTOs.Auth;

public class LoginRequestDto
{
    [Required]
    public string Identifier { get; set; } = string.Empty; // Email or Username

    [Required]
    public string Password { get; set; } = string.Empty;
}

public class RegisterRequestDto
{
    [Required]
    [EmailAddress]
    public string Email { get; set; } = string.Empty;

    public string? Username { get; set; }

    [Required(ErrorMessage = "Full Name is required.")]
    [MaxLength(150)]
    public string Name { get; set; } = string.Empty;

    [Required]
    [MinLength(8, ErrorMessage = "Password must be at least 8 characters long.")]
    public string Password { get; set; } = string.Empty;
}

public class AuthResponseDto
{
    public string Token { get; set; } = string.Empty;
    public UserDto User { get; set; } = null!;
}

public class UserDto
{
    public int Id { get; set; }
    public string Email { get; set; } = string.Empty;
    public string Username { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? RoleTitle { get; set; }
    public string? Location { get; set; }
    public string? Bio { get; set; }
    public string? AvatarUrl { get; set; }
    public string? CoverUrl { get; set; }
    public string? SocialLinksJson { get; set; }
    public int TotalCollections { get; set; }
    public int TotalLinks { get; set; }
}

public class UpdateUserProfileDto
{
    [Required(ErrorMessage = "Name is required.")]
    [MaxLength(150)]
    public string Name { get; set; } = string.Empty;

    [MaxLength(100)]
    public string? Username { get; set; }

    [MaxLength(150)]
    public string? RoleTitle { get; set; }

    [MaxLength(150)]
    public string? Location { get; set; }

    [MaxLength(500)]
    public string? Bio { get; set; }

    [MaxLength(1500000, ErrorMessage = "Avatar payload exceeds maximum allowed size (1.5 MB).")]
    public string? AvatarUrl { get; set; }

    [MaxLength(1500000, ErrorMessage = "Cover payload exceeds maximum allowed size (1.5 MB).")]
    public string? CoverUrl { get; set; }

    [MaxLength(16384, ErrorMessage = "Social links JSON exceeds maximum allowed size (16 KB).")]
    public string? SocialLinksJson { get; set; }
}

public class DeleteAccountRequestDto
{
    [Required(ErrorMessage = "Current password is required to delete your account.")]
    public string Password { get; set; } = string.Empty;

    [MaxLength(32)]
    public string? ConfirmText { get; set; }
}

public class ChangePasswordRequestDto
{
    [Required(ErrorMessage = "Current password is required.")]
    public string CurrentPassword { get; set; } = string.Empty;

    [Required]
    [MinLength(8, ErrorMessage = "New password must be at least 8 characters long.")]
    public string NewPassword { get; set; } = string.Empty;
}
