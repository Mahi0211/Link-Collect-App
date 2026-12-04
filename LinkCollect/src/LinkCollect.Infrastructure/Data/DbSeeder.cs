using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Application.DTOs.Links;
using LinkCollect.Domain.Entities;

namespace LinkCollect.Infrastructure.Data;

public class DbSeeder
{
    private readonly ApplicationDbContext _context;
    private readonly IPasswordHasher _passwordHasher;
    private readonly IConfiguration _configuration;
    private readonly ILogger<DbSeeder> _logger;

    public DbSeeder(
        ApplicationDbContext context,
        IPasswordHasher passwordHasher,
        IConfiguration configuration,
        ILogger<DbSeeder> logger)
    {
        _context = context;
        _passwordHasher = passwordHasher;
        _configuration = configuration;
        _logger = logger;
    }

    private const string InitialBaselineMigrationId = "20261204063252_InitialCreate";
    private const string EfCoreProductVersion = "9.0.2";

    public async Task SeedAsync(bool isDevelopment = false)
    {
        await ApplyMigrationsAsync();

        try
        {
            // Backfill unguessable ShareSlugs for existing collections
            await EnsureCollectionShareSlugsAsync();

            var sampleSeedSetting = _configuration["Seed:EnableSampleData"];
            var enableSampleSeed = !string.IsNullOrWhiteSpace(sampleSeedSetting)
                ? bool.TryParse(sampleSeedSetting, out var explicitOptIn) && explicitOptIn
                : isDevelopment;
            if (!enableSampleSeed)
            {
                return;
            }

            // Optional dev-only demo seeding when explicitly configured via Seed:DefaultPassword
            await EnsureDemoUserAsync();

            if (await _context.Users.AnyAsync(u => u.Email == "becauseiamkira1986@gmail.com"))
            {
                _logger.LogInformation("Database already contains initial seed user. Skipping initial seed.");
                return;
            }

            var defaultSeedPassword = _configuration["Seed:DefaultPassword"];

            // Find sample-data.json path
            var possiblePaths = new[]
            {
                Path.Combine(AppContext.BaseDirectory, "sample-data.json"),
                Path.Combine(Directory.GetCurrentDirectory(), "sample-data.json"),
                Path.Combine(Directory.GetCurrentDirectory(), "..", "..", "my-react-app", "src", "sample-data.json"),
                Path.Combine(Directory.GetCurrentDirectory(), "..", "my-react-app", "src", "sample-data.json"),
                @"d:\FBNation\LinkCollect\my-react-app\src\sample-data.json"
            };

            string? sampleDataPath = possiblePaths.FirstOrDefault(File.Exists);
            if (sampleDataPath == null && string.IsNullOrWhiteSpace(defaultSeedPassword))
            {
                _logger.LogInformation("Skipping initial sample-data seed because neither sample-data.json nor Seed:DefaultPassword is configured.");
                return;
            }

            _logger.LogInformation("Starting database seeding from sample-data.json...");

            string email = "becauseiamkira1986@gmail.com";
            string username = "becauseiamkira1986";
            string name = "Shinigami's Apple";
            string? password = defaultSeedPassword;
            SeedUserImportDto? seedUser = null;

            if (sampleDataPath != null)
            {
                var json = await File.ReadAllTextAsync(sampleDataPath);
                var options = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
                seedUser = JsonSerializer.Deserialize<SeedUserImportDto>(json, options);
                if (seedUser != null)
                {
                    if (!string.IsNullOrWhiteSpace(seedUser.Email)) email = seedUser.Email;
                    if (!string.IsNullOrWhiteSpace(seedUser.Username)) username = seedUser.Username;
                    if (!string.IsNullOrWhiteSpace(seedUser.Name)) name = seedUser.Name;
                    if (!string.IsNullOrWhiteSpace(seedUser.Password)) password = seedUser.Password;
                }
            }

            if (string.IsNullOrWhiteSpace(password))
            {
                _logger.LogInformation("Skipping sample user seed because no password was configured.");
                return;
            }

            var user = new User
            {
                Email = email.ToLowerInvariant(),
                Username = username,
                Name = name,
                PasswordHash = _passwordHasher.HashPassword(password),
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };

            _context.Users.Add(user);
            await _context.SaveChangesAsync();

            if (seedUser?.Collections != null && seedUser.Collections.Count > 0)
            {
                int totalLinksAdded = 0;
                foreach (var colDto in seedUser.Collections)
                {
                    if (string.IsNullOrWhiteSpace(colDto.CollectionName)) continue;

                    var col = new Collection
                    {
                        UserId = user.Id,
                        Name = colDto.CollectionName.Trim(),
                        ShareSlug = Collection.GenerateShareSlug(),
                        CreatedAt = DateTime.UtcNow,
                        UpdatedAt = DateTime.UtcNow
                    };
                    _context.Collections.Add(col);
                    await _context.SaveChangesAsync();

                    foreach (var rawUrl in colDto.Links)
                    {
                        if (string.IsNullOrWhiteSpace(rawUrl)) continue;
                        var url = rawUrl.Trim();
                        var domain = ExtractDomain(url);
                        var title = GetFallbackTitle(url, domain);

                        var linkItem = new LinkItem
                        {
                            UserId = user.Id,
                            CollectionId = col.Id,
                            Url = url,
                            Title = title,
                            Domain = domain,
                            CreatedAt = DateTime.UtcNow,
                            UpdatedAt = DateTime.UtcNow
                        };
                        _context.Links.Add(linkItem);
                        totalLinksAdded++;
                    }
                }

                await _context.SaveChangesAsync();
                _logger.LogInformation("Database seeded successfully with {Count} collections and {Links} links.",
                    seedUser.Collections.Count, totalLinksAdded);
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "An error occurred while seeding the database.");
        }
    }

    private static string ExtractDomain(string url)
    {
        try
        {
            var uri = new Uri(url);
            return uri.Host.Replace("www.", "");
        }
        catch
        {
            return "link";
        }
    }

    private static string GetFallbackTitle(string url, string domain)
    {
        try
        {
            var uri = new Uri(url);
            var lastSegment = uri.Segments.LastOrDefault()?.Trim('/');
            if (!string.IsNullOrWhiteSpace(lastSegment) && lastSegment.Length > 2)
            {
                var cleaned = lastSegment.Replace("-", " ").Replace("_", " ");
                if (cleaned.EndsWith(".html", StringComparison.OrdinalIgnoreCase))
                {
                    cleaned = cleaned.Substring(0, cleaned.Length - 5);
                }
                if (cleaned.Length > 60) cleaned = cleaned.Substring(0, 60) + "...";
                return char.ToUpper(cleaned[0]) + cleaned.Substring(1);
            }
        }
        catch { }

        return $"{domain} resource";
    }

    public async Task EnsureDemoUserAsync()
    {
        try
        {
            var targetEmail = _configuration["Seed:DemoEmail"];
            var demoPassword = _configuration["Seed:DefaultPassword"];
            if (string.IsNullOrWhiteSpace(targetEmail) || string.IsNullOrWhiteSpace(demoPassword))
            {
                return;
            }

            var normalizedEmail = targetEmail.Trim().ToLowerInvariant();
            var exists = await _context.Users
                .AnyAsync(u => u.Email.ToLower() == normalizedEmail);

            if (!exists)
            {
                _logger.LogInformation("Creating configured dev demo user {Email}...", normalizedEmail);
                var user = new User
                {
                    Email = normalizedEmail,
                    Username = "Lionel Mahi",
                    Name = "Lionel Mahi",
                    PasswordHash = _passwordHasher.HashPassword(demoPassword),
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                };

                _context.Users.Add(user);
                await _context.SaveChangesAsync();
                _logger.LogInformation("Configured dev demo user {Email} created cleanly.", normalizedEmail);
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error while ensuring configured dev demo user exists.");
        }
    }

    private async Task ApplyMigrationsAsync()
    {
        if (!_context.Database.IsRelational())
        {
            await _context.Database.EnsureCreatedAsync();
            return;
        }

        var providerName = _context.Database.ProviderName ?? string.Empty;
        if (providerName.Contains("MySql", StringComparison.OrdinalIgnoreCase))
        {
            await AdoptLegacyEnsureCreatedSchemaIfNeededAsync();
        }

        await _context.Database.MigrateAsync();
    }

    private async Task AdoptLegacyEnsureCreatedSchemaIfNeededAsync()
    {
        var conn = _context.Database.GetDbConnection();
        var shouldClose = conn.State != System.Data.ConnectionState.Open;
        if (shouldClose)
        {
            await conn.OpenAsync();
        }

        try
        {
            static async Task<bool> TableExistsAsync(System.Data.Common.DbConnection connection, string tableLower)
            {
                await using var cmd = connection.CreateCommand();
                cmd.CommandText = "SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = @tableName";
                var param = cmd.CreateParameter();
                param.ParameterName = "@tableName";
                param.Value = tableLower;
                cmd.Parameters.Add(param);
                var result = await cmd.ExecuteScalarAsync();
                return Convert.ToInt64(result) > 0;
            }

            var historyExists = await TableExistsAsync(conn, "__efmigrationshistory");
            if (historyExists)
            {
                return;
            }

            var usersExists = await TableExistsAsync(conn, "users");
            if (!usersExists)
            {
                return;
            }

            _logger.LogInformation("Detected pre-migration schema created without EF history; adopting baseline migration {MigrationId}.", InitialBaselineMigrationId);

            await using (var createCmd = conn.CreateCommand())
            {
                createCmd.CommandText = """
                    CREATE TABLE IF NOT EXISTS `__EFMigrationsHistory` (
                        `MigrationId` varchar(150) CHARACTER SET utf8mb4 NOT NULL,
                        `ProductVersion` varchar(32) CHARACTER SET utf8mb4 NOT NULL,
                        PRIMARY KEY (`MigrationId`)
                    ) CHARACTER SET=utf8mb4;
                    """;
                await createCmd.ExecuteNonQueryAsync();
            }

            await using (var insertCmd = conn.CreateCommand())
            {
                insertCmd.CommandText = """
                    INSERT IGNORE INTO `__EFMigrationsHistory` (`MigrationId`, `ProductVersion`)
                    VALUES (@migrationId, @productVersion);
                    """;
                var pId = insertCmd.CreateParameter();
                pId.ParameterName = "@migrationId";
                pId.Value = InitialBaselineMigrationId;
                insertCmd.Parameters.Add(pId);

                var pVer = insertCmd.CreateParameter();
                pVer.ParameterName = "@productVersion";
                pVer.Value = EfCoreProductVersion;
                insertCmd.Parameters.Add(pVer);

                await insertCmd.ExecuteNonQueryAsync();
            }
        }
        finally
        {
            if (shouldClose)
            {
                await conn.CloseAsync();
            }
        }
    }

    private async Task EnsureCollectionShareSlugsAsync()
    {
        try
        {
            var collectionsMissingSlug = await _context.Collections
                .Where(c => string.IsNullOrEmpty(c.ShareSlug))
                .ToListAsync();

            if (collectionsMissingSlug.Count > 0)
            {
                foreach (var col in collectionsMissingSlug)
                {
                    col.ShareSlug = Collection.GenerateShareSlug();
                }

                await _context.SaveChangesAsync();
                _logger.LogInformation("Backfilled ShareSlug for {Count} collections.", collectionsMissingSlug.Count);
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error while ensuring collection share slugs.");
        }
    }
}
