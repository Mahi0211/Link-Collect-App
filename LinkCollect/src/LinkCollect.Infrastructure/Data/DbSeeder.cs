using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Application.DTOs.Links;
using LinkCollect.Domain.Entities;

namespace LinkCollect.Infrastructure.Data;

public class DbSeeder
{
    private readonly ApplicationDbContext _context;
    private readonly IPasswordHasher _passwordHasher;
    private readonly ILogger<DbSeeder> _logger;

    public DbSeeder(
        ApplicationDbContext context,
        IPasswordHasher passwordHasher,
        ILogger<DbSeeder> logger)
    {
        _context = context;
        _passwordHasher = passwordHasher;
        _logger = logger;
    }

    public async Task SeedAsync()
    {
        try
        {
            // Ensure database schema is created
            await _context.Database.EnsureCreatedAsync();

            // Ensure any newly added User/Collection/Link columns exist in an existing database
            await EnsureSchemaUpdatedAsync();

            // Backfill unguessable ShareSlugs for existing collections
            await EnsureCollectionShareSlugsAsync();

            // Always ensure the clean demo user exists
            await EnsureDemoUserAsync();

            if (await _context.Users.AnyAsync(u => u.Email == "becauseiamkira1986@gmail.com"))
            {
                _logger.LogInformation("Database already contains initial seed user. Skipping initial seed.");
                return;
            }

            _logger.LogInformation("Starting database seeding from sample-data.json...");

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

            string email = "becauseiamkira1986@gmail.com";
            string username = "becauseiamkira1986";
            string name = "Shinigami's Apple";
            string password = "Mahin@99";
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
            var targetEmail = "lionelmahi9@gmail.com";
            var user = await _context.Users
                .FirstOrDefaultAsync(u => u.Email.ToLower() == targetEmail);

            if (user == null)
            {
                _logger.LogInformation("Creating user {Email}...", targetEmail);
                user = new User
                {
                    Email = targetEmail,
                    Username = "Lionel Mahi",
                    Name = "Lionel Mahi",
                    PasswordHash = _passwordHasher.HashPassword("Mahin@99"),
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                };

                _context.Users.Add(user);
                await _context.SaveChangesAsync();
                _logger.LogInformation("User {Email} created successfully as a clean account.", targetEmail);
            }
            else
            {
                // Ensure demo user's standard credentials/identity are intact
                if (user.Username != "Lionel Mahi" || user.Name != "Lionel Mahi")
                {
                    user.Username = "Lionel Mahi";
                    user.Name = "Lionel Mahi";
                    await _context.SaveChangesAsync();
                }

                // Clean up any previously seeded dummy collections so the account is completely fresh
                var dummyCols = await _context.Collections
                    .Where(c => c.UserId == user.Id && (c.Name == "Web Development" || c.Name == "Design & UI Tools" || c.Name == "Tech News & AI"))
                    .ToListAsync();

                if (dummyCols.Any())
                {
                    var dummyColIds = dummyCols.Select(c => c.Id).ToList();
                    var dummyLinks = await _context.Links.Where(l => l.UserId == user.Id && l.CollectionId.HasValue && dummyColIds.Contains(l.CollectionId.Value)).ToListAsync();
                    _context.Links.RemoveRange(dummyLinks);
                    _context.Collections.RemoveRange(dummyCols);
                    await _context.SaveChangesAsync();
                    _logger.LogInformation("Cleaned up dummy collections for user {Email}.", targetEmail);
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error while ensuring user exists.");
        }
    }

    private async Task EnsureSchemaUpdatedAsync()
    {
        var userColumns = new (string Name, string Type)[]
        {
            ("RoleTitle", "VARCHAR(150) NULL"),
            ("Location", "VARCHAR(150) NULL"),
            ("Bio", "VARCHAR(500) NULL"),
            ("AvatarUrl", "LONGTEXT NULL"),
            ("CoverUrl", "LONGTEXT NULL"),
            ("SocialLinksJson", "LONGTEXT NULL")
        };

        foreach (var (col, type) in userColumns)
        {
            await EnsureColumnAsync("Users", "users", col, type);
        }

        await EnsureColumnAsync("Links", "links", "ThumbnailUrl", "LONGTEXT NULL");
        await EnsureColumnAsync("Collections", "collections", "ShareSlug", "VARCHAR(64) NULL");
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

            var indexSqlStatements = new[]
            {
                "CREATE UNIQUE INDEX `IX_Collections_ShareSlug` ON `Collections` (`ShareSlug`);",
                "CREATE UNIQUE INDEX `IX_Collections_ShareSlug` ON `collections` (`ShareSlug`);"
            };

            foreach (var indexSql in indexSqlStatements)
            {
                try
                {
#pragma warning disable EF1002
                    await _context.Database.ExecuteSqlRawAsync(indexSql);
#pragma warning restore EF1002
                    break;
                }
                catch
                {
                    // Index already exists or alternate table casing
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error while ensuring collection share slugs.");
        }
    }

    private async Task EnsureColumnAsync(string tablePascal, string tableLower, string col, string type)
    {
        // Try adding column if not exists
        try
        {
            await _context.Database.ExecuteSqlRawAsync($"ALTER TABLE `{tablePascal}` ADD COLUMN `{col}` {type};");
        }
        catch
        {
            try
            {
                await _context.Database.ExecuteSqlRawAsync($"ALTER TABLE `{tableLower}` ADD COLUMN `{col}` {type};");
            }
            catch
            {
                // Column already exists or schema not modified
            }
        }

        // Ensure columns that hold large data (images, JSON) are widened to LONGTEXT
        if (type.StartsWith("LONGTEXT", StringComparison.OrdinalIgnoreCase))
        {
            try
            {
                await _context.Database.ExecuteSqlRawAsync($"ALTER TABLE `{tablePascal}` MODIFY COLUMN `{col}` LONGTEXT NULL;");
            }
            catch
            {
                try
                {
                    await _context.Database.ExecuteSqlRawAsync($"ALTER TABLE `{tableLower}` MODIFY COLUMN `{col}` LONGTEXT NULL;");
                }
                catch
                {
                    // Column modification not needed or unsupported
                }
            }
        }
    }
}
