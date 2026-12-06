using Microsoft.EntityFrameworkCore;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Infrastructure.Data;
using LinkCollect.Infrastructure.Services;

namespace LinkCollect.Api.Services;

public class LinkEnrichmentWorker : BackgroundService
{
    private readonly LinkEnrichmentQueue _queue;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly IMetadataService _metadataService;
    private readonly ILogger<LinkEnrichmentWorker> _logger;

    public LinkEnrichmentWorker(
        LinkEnrichmentQueue queue,
        IServiceScopeFactory scopeFactory,
        IMetadataService metadataService,
        ILogger<LinkEnrichmentWorker> logger)
    {
        _queue = queue;
        _scopeFactory = scopeFactory;
        _metadataService = metadataService;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var linkId in _queue.ReadAllAsync(stoppingToken))
        {
            try
            {
                await ProcessLinkAsync(linkId, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "Background enrichment skipped for link {LinkId}", linkId);
            }
        }
    }

    private async Task ProcessLinkAsync(int linkId, CancellationToken cancellationToken)
    {
        using var scope = _scopeFactory.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();

        var link = await context.Links.FirstOrDefaultAsync(l => l.Id == linkId && !l.IsDeleted, cancellationToken);
        if (link == null) return;

        var safety = _metadataService.EvaluateUrlSafety(link.Url);
        link.SafetyStatus = safety.Status;
        link.SafetyNotes = safety.Notes;

        try
        {
            var status = await _metadataService.CheckLinkStatusAsync(link.Url, link.Id, cancellationToken);
            link.IsAlive = status.IsAlive;
            link.LastHttpStatus = status.StatusCode;
            link.LastCheckedAt = DateTime.UtcNow;
        }
        catch
        {
            // Preserve existing health status on transient network or SSRF errors
        }

        if (link.ThumbnailUrl == null)
        {
            try
            {
                var meta = await _metadataService.ScrapeMetadataAsync(link.Url, cancellationToken);
                link.ThumbnailUrl = string.IsNullOrWhiteSpace(meta.Image) ? string.Empty : meta.Image.Trim();
            }
            catch
            {
                link.ThumbnailUrl = string.Empty;
            }
        }

        await context.SaveChangesAsync(cancellationToken);
    }
}
