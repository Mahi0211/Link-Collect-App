using LinkCollect.Application.Common.Exceptions;
using LinkCollect.Application.Services;

namespace LinkCollect.UnitTests;

public class MetadataServiceTests
{
    [Theory]
    [InlineData("http://localhost/admin")]
    [InlineData("http://sub.localhost:8080/")]
    [InlineData("http://127.0.0.1/")]
    [InlineData("http://[::1]/")]
    [InlineData("http://169.254.169.254/latest/meta-data/")]
    [InlineData("http://metadata.google.internal/computeMetadata/v1/")]
    [InlineData("http://10.0.0.1/internal")]
    [InlineData("http://172.16.0.1/internal")]
    [InlineData("http://192.168.1.1/router")]
    [InlineData("http://100.64.0.1/cgnat")]
    [InlineData("http://printer.local/")]
    [InlineData("file:///etc/passwd")]
    [InlineData("javascript:alert(1)")]
    [InlineData("https://user:pass@example.com/")]
    public async Task ScrapeMetadataAsync_BlockedOrInternalUrl_ThrowsBadRequestException(string targetUrl)
    {
        var service = new MetadataService();
        await Assert.ThrowsAsync<BadRequestException>(() => service.ScrapeMetadataAsync(targetUrl));
    }

    [Theory]
    [InlineData("http://127.0.0.1:5070/health")]
    [InlineData("http://169.254.169.254/latest/meta-data/")]
    [InlineData("http://10.10.0.5/")]
    [InlineData("http://[::ffff:127.0.0.1]/")]
    [InlineData("ftp://example.com/file")]
    public async Task CheckLinkStatusAsync_BlockedOrUnsafeUrl_ThrowsBadRequestException(string targetUrl)
    {
        var service = new MetadataService();
        await Assert.ThrowsAsync<BadRequestException>(() => service.CheckLinkStatusAsync(targetUrl));
    }

    [Fact]
    public async Task ScrapeMetadataAsync_UnreachableOrNoIconSite_DoesNotLeakToThirdPartyFaviconProxy()
    {
        var service = new MetadataService();
        var metadata = await service.ScrapeMetadataAsync("https://nonexistent.invalid/private-secret-link");

        Assert.Equal("nonexistent.invalid", metadata.Domain);
        Assert.Null(metadata.Favicon);
    }

    [Theory]
    [InlineData("https://react.dev/learn", "Safe")]
    [InlineData("http://docs.python.org/3/", "Caution")]
    [InlineData("https://xn--pple-43d.com/login", "Warning")]
    [InlineData("http://198.51.100.10/login", "Warning")]
    [InlineData("https://user:pass@evil.example.com/auth", "Warning")]
    public void EvaluateUrlSafety_ClassifiesSafeCautionAndWarningUrls(string targetUrl, string expectedStatus)
    {
        var service = new MetadataService();
        var result = service.EvaluateUrlSafety(targetUrl);

        Assert.Equal(expectedStatus, result.Status);
    }

    [Fact]
    public void BuildExtractiveSummary_ExtractsTopSentencesAndKeyTopics()
    {
        var text = "PostgreSQL indexing dramatically improves analytical query throughput on large bookmark collections. " +
                   "Short filler phrase. " +
                   "Composite B-tree indexes accelerate canonical URL hash lookups during import deduplication workflows. " +
                   "Proper connection pooling prevents memory spikes when background workers execute health checks.";

        var summary = MetadataService.BuildExtractiveSummary(
            linkId: 7,
            cleanUrl: "https://db.example.org/postgres-indexing",
            sourceText: text,
            fallbackTitle: "PostgreSQL Indexing Guide",
            domain: "db.example.org"
        );

        Assert.Equal(7, summary.LinkId);
        Assert.False(string.IsNullOrWhiteSpace(summary.Summary));
        Assert.Contains("PostgreSQL", summary.Summary, StringComparison.OrdinalIgnoreCase);
        Assert.NotEmpty(summary.KeyTopics);
        Assert.True(summary.ReadingMinutes >= 1);
    }

    [Fact]
    public async Task SummarizeUrlAsync_PrivateLoopbackUrl_ThrowsBadRequestException()
    {
        var service = new MetadataService();
        await Assert.ThrowsAsync<BadRequestException>(() => service.SummarizeUrlAsync(
            "http://127.0.0.1:8080/internal-admin",
            linkId: 99,
            fallbackTitle: "Local Dashboard",
            fallbackNotes: "Internal monitoring panel documentation."
        ));
    }

    [Fact]
    public async Task SummarizeUrlAsync_UnreachablePublicUrl_FallsBackToTitleAndNotes()
    {
        var service = new MetadataService();
        var summary = await service.SummarizeUrlAsync(
            "https://nonexistent.invalid/architecture-notes",
            linkId: 99,
            fallbackTitle: "Distributed Caching Guide",
            fallbackNotes: "Write-through caching strategies preserve freshness while reducing primary database read pressure."
        );

        Assert.Equal(99, summary.LinkId);
        Assert.Contains("Write-through caching strategies", summary.Summary);
        Assert.NotEmpty(summary.KeyTopics);
    }
}
