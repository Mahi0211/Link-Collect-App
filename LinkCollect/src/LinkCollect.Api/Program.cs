using System.Text;
using System.Threading.RateLimiting;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.FileProviders;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using Scalar.AspNetCore;
using LinkCollect.Application;
using LinkCollect.Infrastructure;
using LinkCollect.Infrastructure.Data;
using LinkCollect.Infrastructure.Services;
using LinkCollect.Api.Hubs;
using LinkCollect.Api.Middleware;

var builder = WebApplication.CreateBuilder(args);

// Bind to Render dynamic PORT if present
var port = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrEmpty(port))
{
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
}

// Add Application & Infrastructure Layers
builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddHostedService<LinkCollect.Api.Services.LinkEnrichmentWorker>();
builder.Services.AddMemoryCache();

// Add Controllers & SignalR
builder.Services.AddSignalR();
builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.PropertyNameCaseInsensitive = true;
    });

// Configure CORS from allowlist (appsettings + optional CORS_ALLOWED_ORIGINS env var)
var configuredOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? Array.Empty<string>();
var envOriginsRaw = Environment.GetEnvironmentVariable("CORS_ALLOWED_ORIGINS");
var envOrigins = string.IsNullOrWhiteSpace(envOriginsRaw)
    ? Array.Empty<string>()
    : envOriginsRaw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

var allowedOrigins = configuredOrigins
    .Concat(envOrigins)
    .Select(o => o.Trim().TrimEnd('/'))
    .Where(o => !string.IsNullOrWhiteSpace(o))
    .Distinct(StringComparer.OrdinalIgnoreCase)
    .ToArray();

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
    {
        if (allowedOrigins.Length > 0)
        {
            policy.WithOrigins(allowedOrigins)
                  .AllowAnyHeader()
                  .AllowAnyMethod()
                  .AllowCredentials();
        }
        else if (builder.Environment.IsDevelopment())
        {
            policy.WithOrigins("http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:3000")
                  .AllowAnyHeader()
                  .AllowAnyMethod()
                  .AllowCredentials();
        }
    });
});

// Configure JWT Authentication using unified secret resolution (fail-fast if missing/weak)
var (jwtSecret, jwtIssuer, jwtAudience, _) = JwtSettingsHelper.ResolveSettings(builder.Configuration);

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.RequireHttpsMetadata = !builder.Environment.IsDevelopment();
    options.SaveToken = true;
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret)),
        ValidateIssuer = true,
        ValidIssuer = jwtIssuer,
        ValidateAudience = true,
        ValidAudience = jwtAudience,
        ValidateLifetime = true,
        ClockSkew = TimeSpan.Zero
    };

    options.Events = new JwtBearerEvents
    {
        OnMessageReceived = context =>
        {
            var accessToken = context.Request.Query["access_token"];
            var path = context.HttpContext.Request.Path;
            if (!string.IsNullOrEmpty(accessToken) && path.StartsWithSegments("/hubs/chat"))
            {
                context.Token = accessToken;
            }
            return Task.CompletedTask;
        },
        OnTokenValidated = async context =>
        {
            var userIdClaim =
                context.Principal?.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value ??
                context.Principal?.FindFirst("nameid")?.Value;
            var tvClaim = context.Principal?.FindFirst("tv")?.Value;

            if (!int.TryParse(userIdClaim, out var uid) || !int.TryParse(tvClaim, out var tokenVersion))
            {
                context.Fail("Invalid authentication token claims.");
                return;
            }

            var cache = context.HttpContext.RequestServices.GetRequiredService<Microsoft.Extensions.Caching.Memory.IMemoryCache>();
            var cacheKey = $"auth:tv:{uid}";

            if (!cache.TryGetValue(cacheKey, out int currentVersion))
            {
                var db = context.HttpContext.RequestServices.GetRequiredService<LinkCollect.Application.Common.Interfaces.IApplicationDbContext>();
                var dbVersion = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
                    Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.AsNoTracking(db.Users)
                        .Where(u => u.Id == uid)
                        .Select(u => (int?)u.TokenVersion));

                if (!dbVersion.HasValue)
                {
                    context.Fail("Account no longer exists.");
                    return;
                }

                currentVersion = dbVersion.Value;
                cache.Set(cacheKey, currentVersion, TimeSpan.FromMinutes(2));
            }

            if (tokenVersion != currentVersion)
            {
                context.Fail("Session has been revoked. Please sign in again.");
            }
        }
    };
});

builder.Services.AddAuthorization();

// Per-IP partitioned rate limiting for auth and profile endpoints
static string GetClientPartitionKey(HttpContext context) =>
    context.Connection.RemoteIpAddress?.ToString() ?? "unknown";

var rateLimitingEnabled = builder.Configuration.GetValue("RateLimiting:Enabled", true);

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

    options.AddPolicy("AuthRateLimit", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: GetClientPartitionKey(httpContext),
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = rateLimitingEnabled ? 30 : 10000,
                Window = TimeSpan.FromMinutes(1),
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                QueueLimit = 0
            }));

    options.AddPolicy("StrictAuthLimit", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: GetClientPartitionKey(httpContext),
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = rateLimitingEnabled ? 12 : 10000,
                Window = TimeSpan.FromMinutes(1),
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                QueueLimit = 0
            }));
});

// Modern OpenAPI documentation
builder.Services.AddOpenApi();

var app = builder.Build();

// Automatically initialize schema and optional dev seeding
using (var scope = app.Services.CreateScope())
{
    var seeder = scope.ServiceProvider.GetRequiredService<DbSeeder>();
    await seeder.SeedAsync(app.Environment.IsDevelopment());
}

// HTTP request pipeline
app.UseMiddleware<GlobalExceptionHandlerMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.MapScalarApiReference(options =>
    {
        options.WithTitle("LinkCollect API Reference");
        options.WithTheme(ScalarTheme.Moon);
    });
}

app.UseCors("AllowFrontend");
app.UseRateLimiter();

// Prevent browsers/proxies from heuristically caching API or SignalR responses
app.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments("/api") || context.Request.Path.StartsWithSegments("/hubs"))
    {
        context.Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
        context.Response.Headers.Pragma = "no-cache";
    }
    await next();
});

app.UseAuthentication();
app.UseAuthorization();

// Lightweight health check endpoint for uptime pinging / Render health probes
app.MapGet("/health", () => Results.Ok(new { status = "healthy", timestamp = DateTime.UtcNow }));
app.MapGet("/api/health", () => Results.Ok(new { status = "healthy", timestamp = DateTime.UtcNow }));

app.MapControllers();
app.MapHub<ChatHub>("/hubs/chat");

// Ensure unmatched API or SignalR paths return clean JSON 404 instead of SPA index.html (405 on POST)
app.Map("/api/{**catchAll}", () => Results.NotFound(new { message = "API endpoint not found." }));
app.Map("/hubs/{**catchAll}", () => Results.NotFound(new { message = "SignalR hub endpoint not found." }));

// Serve production frontend assets (React SPA)
var possibleDistPaths = new[]
{
    Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath, "..", "..", "..", "my-react-app", "dist")),
    Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath, "..", "..", "my-react-app", "dist")),
    Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath, "wwwroot")),
    @"d:\FBNation\LinkCollect\my-react-app\dist"
};

var clientDistPath = possibleDistPaths.FirstOrDefault(Directory.Exists);

if (Directory.Exists(clientDistPath))
{
    var fileProvider = new PhysicalFileProvider(clientDistPath);
    app.UseDefaultFiles(new DefaultFilesOptions
    {
        FileProvider = fileProvider
    });
    app.UseStaticFiles(new StaticFileOptions
    {
        FileProvider = fileProvider
    });
    app.MapFallbackToFile("index.html", new StaticFileOptions
    {
        FileProvider = fileProvider
    });
}

app.Run();

public partial class Program { }
