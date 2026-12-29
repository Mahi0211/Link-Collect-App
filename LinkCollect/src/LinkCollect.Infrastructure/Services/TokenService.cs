using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Domain.Entities;

namespace LinkCollect.Infrastructure.Services;

public static class JwtSettingsHelper
{
    public const int MinimumSecretBytes = 32;

    public static (string SecretKey, string Issuer, string Audience, int ExpiryHours) ResolveSettings(IConfiguration configuration)
    {
        var secret = configuration["Jwt:SecretKey"];
        if (string.IsNullOrWhiteSpace(secret))
        {
            secret = Environment.GetEnvironmentVariable("JWT_SECRET_KEY")
                ?? Environment.GetEnvironmentVariable("JWT_SECRET");
        }

        if (string.IsNullOrWhiteSpace(secret) || Encoding.UTF8.GetByteCount(secret.Trim()) < MinimumSecretBytes)
        {
            throw new InvalidOperationException(
                "Jwt:SecretKey is missing or shorter than 32 bytes. Configure Jwt:SecretKey via User Secrets or environment variables.");
        }

        var issuer = configuration["Jwt:Issuer"];
        if (string.IsNullOrWhiteSpace(issuer)) issuer = "LinkCollectApi";

        var audience = configuration["Jwt:Audience"];
        if (string.IsNullOrWhiteSpace(audience)) audience = "LinkCollectFrontend";

        var expiryHours = int.TryParse(configuration["Jwt:ExpiryHours"], out var hours) && hours > 0 ? hours : 72;

        return (secret.Trim(), issuer, audience, expiryHours);
    }
}

public class TokenService : ITokenService
{
    private readonly IConfiguration _configuration;

    public TokenService(IConfiguration configuration)
    {
        _configuration = configuration;
    }

    public string GenerateJwtToken(User user)
    {
        var (secret, issuer, audience, expiryHours) = JwtSettingsHelper.ResolveSettings(_configuration);

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
        var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Email, user.Email),
            new Claim(ClaimTypes.Name, user.Username),
            new Claim("fullName", user.Name),
            new Claim("tv", user.TokenVersion.ToString())
        };

        var tokenDescriptor = new SecurityTokenDescriptor
        {
            Subject = new ClaimsIdentity(claims),
            Expires = DateTime.UtcNow.AddHours(expiryHours),
            Issuer = issuer,
            Audience = audience,
            SigningCredentials = credentials
        };

        var tokenHandler = new JwtSecurityTokenHandler();
        var token = tokenHandler.CreateToken(tokenDescriptor);

        return tokenHandler.WriteToken(token);
    }
}
