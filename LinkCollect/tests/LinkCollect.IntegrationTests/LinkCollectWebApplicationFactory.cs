using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Domain.Entities;
using LinkCollect.Infrastructure.Data;

namespace LinkCollect.IntegrationTests;

public class LinkCollectWebApplicationFactory : WebApplicationFactory<Program>
{
    private readonly string _databaseName = $"LinkCollectIntegration_{Guid.NewGuid():N}";
    private readonly string _environmentName;
    private readonly bool _enableRateLimiting;

    public LinkCollectWebApplicationFactory()
        : this(Environments.Development, enableRateLimiting: false)
    {
    }

    protected LinkCollectWebApplicationFactory(string environmentName, bool enableRateLimiting)
    {
        _environmentName = environmentName;
        _enableRateLimiting = enableRateLimiting;
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment(_environmentName);

        // UseSetting populates Host/WebApplication.Configuration before Program.cs evaluates builder.Configuration
        builder.UseSetting("ConnectionStrings:DefaultConnection", "Server=localhost;Port=3306;Database=linkcollect_test;User=test;Password=test;");
        builder.UseSetting("Jwt:SecretKey", "IntegrationTestSigningSecretKey_Min32Chars_2026!");
        builder.UseSetting("Jwt:Issuer", "LinkCollectApi");
        builder.UseSetting("Jwt:Audience", "LinkCollectFrontend");
        builder.UseSetting("Jwt:ExpiryHours", "2");
        builder.UseSetting("Seed:EnableSampleData", "false");
        builder.UseSetting("RateLimiting:Enabled", _enableRateLimiting ? "true" : "false");

        builder.ConfigureServices(services =>
        {
            services.RemoveAll<DbContextOptions<ApplicationDbContext>>();
            services.RemoveAll<DbContextOptions>();

            var efConfigDescriptors = services
                .Where(d => d.ServiceType.IsGenericType &&
                            d.ServiceType.GetGenericTypeDefinition() == typeof(IDbContextOptionsConfiguration<>))
                .ToList();
            foreach (var descriptor in efConfigDescriptors)
            {
                services.Remove(descriptor);
            }

            var inMemoryServiceProvider = new ServiceCollection()
                .AddEntityFrameworkInMemoryDatabase()
                .BuildServiceProvider();

            services.AddDbContext<ApplicationDbContext>(options =>
            {
                options.UseInMemoryDatabase(_databaseName)
                    .UseInternalServiceProvider(inMemoryServiceProvider);
            });
        });
    }

    protected override IHost CreateHost(IHostBuilder builder)
    {
        var host = base.CreateHost(builder);

        using var scope = host.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var passwordHasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher>();

        if (!context.Users.Any(u => u.Email == "becauseiamkira1986@gmail.com"))
        {
            context.Users.Add(new User
            {
                Email = "becauseiamkira1986@gmail.com",
                Username = "becauseiamkira1986",
                Name = "Test Curator One",
                PasswordHash = passwordHasher.HashPassword("Mahin@99"),
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            });
        }

        if (!context.Users.Any(u => u.Email == "lionelmahi9@gmail.com"))
        {
            context.Users.Add(new User
            {
                Email = "lionelmahi9@gmail.com",
                Username = "Lionel Mahi",
                Name = "Lionel Mahi",
                PasswordHash = passwordHasher.HashPassword("Mahin@99"),
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            });
        }

        context.SaveChanges();

        return host;
    }
}

public sealed class ProductionEnvironmentWebApplicationFactory : LinkCollectWebApplicationFactory
{
    public ProductionEnvironmentWebApplicationFactory()
        : base(Environments.Production, enableRateLimiting: false)
    {
    }
}

public sealed class RateLimitedWebApplicationFactory : LinkCollectWebApplicationFactory
{
    public RateLimitedWebApplicationFactory()
        : base(Environments.Development, enableRateLimiting: true)
    {
    }
}
