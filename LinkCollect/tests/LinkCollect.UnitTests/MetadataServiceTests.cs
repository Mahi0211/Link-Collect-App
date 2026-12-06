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
}
