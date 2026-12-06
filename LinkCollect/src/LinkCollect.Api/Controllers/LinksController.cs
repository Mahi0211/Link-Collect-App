using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Application.DTOs.Links;

namespace LinkCollect.Api.Controllers;

[Authorize]
public class LinksController : BaseApiController
{
    private readonly ILinkService _linkService;
    private readonly IMetadataService _metadataService;

    public LinksController(ILinkService linkService, IMetadataService metadataService)
    {
        _linkService = linkService;
        _metadataService = metadataService;
    }

    [HttpGet]
    public async Task<ActionResult<List<LinkDto>>> GetLinks(
        [FromQuery] int? collectionId,
        [FromQuery] string? view,
        [FromQuery] string? tag,
        [FromQuery] string? search,
        [FromQuery] string? sort,
        CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var links = await _linkService.GetUserLinksAsync(userId, collectionId, view, tag, search, sort, cancellationToken);
        return Ok(links);
    }

    [HttpGet("paged")]
    public async Task<ActionResult<PagedResult<LinkDto>>> GetLinksPaged(
        [FromQuery] int? collectionId,
        [FromQuery] string? view,
        [FromQuery] string? tag,
        [FromQuery] string? search,
        [FromQuery] string? sort,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 24,
        CancellationToken cancellationToken = default)
    {
        var userId = GetUserId();
        var result = await _linkService.GetUserLinksPagedAsync(
            userId, collectionId, view, tag, search, sort, page, pageSize, cancellationToken);
        return Ok(result);
    }

    [HttpGet("trash")]
    public async Task<ActionResult<List<LinkDto>>> GetTrashLinks(CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var links = await _linkService.GetTrashLinksAsync(userId, cancellationToken);
        return Ok(links);
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<LinkDto>> GetLinkById(int id, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var link = await _linkService.GetLinkByIdAsync(userId, id, cancellationToken);
        return Ok(link);
    }

    [HttpPost]
    public async Task<ActionResult<LinkDto>> CreateLink([FromBody] CreateLinkDto request, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var link = await _linkService.CreateLinkAsync(userId, request, cancellationToken);
        return CreatedAtAction(nameof(GetLinkById), new { id = link.Id }, link);
    }

    [HttpPut("{id:int}")]
    public async Task<ActionResult<LinkDto>> UpdateLink(int id, [FromBody] UpdateLinkDto request, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var link = await _linkService.UpdateLinkAsync(userId, id, request, cancellationToken);
        return Ok(link);
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteLink(int id, [FromQuery] bool permanent = false, CancellationToken cancellationToken = default)
    {
        var userId = GetUserId();
        await _linkService.DeleteLinkAsync(userId, id, permanent, cancellationToken);
        return NoContent();
    }

    [HttpPost("{id:int}/restore")]
    public async Task<ActionResult<LinkDto>> RestoreLink(int id, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var restored = await _linkService.RestoreLinkAsync(userId, id, cancellationToken);
        return Ok(restored);
    }

    [HttpDelete("{id:int}/permanent")]
    public async Task<IActionResult> PermanentDeleteLink(int id, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        await _linkService.DeleteLinkAsync(userId, id, permanent: true, cancellationToken);
        return NoContent();
    }

    [HttpDelete("trash")]
    public async Task<ActionResult<object>> EmptyTrash(CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var removedCount = await _linkService.EmptyTrashAsync(userId, cancellationToken);
        return Ok(new { message = $"Permanently deleted {removedCount} link(s) from Trash.", count = removedCount });
    }

    [HttpPatch("{id:int}/favorite")]
    public async Task<ActionResult<LinkDto>> ToggleFavorite(int id, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var link = await _linkService.ToggleFavoriteAsync(userId, id, cancellationToken);
        return Ok(link);
    }

    [HttpPatch("{id:int}/read-later")]
    public async Task<ActionResult<LinkDto>> ToggleReadLater(int id, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var link = await _linkService.ToggleReadLaterAsync(userId, id, cancellationToken);
        return Ok(link);
    }

    [HttpPatch("{id:int}/archive")]
    public async Task<ActionResult<LinkDto>> ToggleArchive(int id, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var link = await _linkService.ToggleArchiveAsync(userId, id, cancellationToken);
        return Ok(link);
    }

    [HttpPatch("{id:int}/watched")]
    public async Task<ActionResult<LinkDto>> ToggleWatched(int id, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var link = await _linkService.ToggleWatchedAsync(userId, id, cancellationToken);
        return Ok(link);
    }

    [HttpPatch("{id:int}/rate")]
    public async Task<ActionResult<LinkDto>> RateLink(int id, [FromBody] RateLinkDto request, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var link = await _linkService.RateLinkAsync(userId, id, request.Rating, cancellationToken);
        return Ok(link);
    }

    [HttpPost("seed")]
    public async Task<ActionResult<object>> SeedUserData([FromBody] SeedUserImportDto seedData, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var count = await _linkService.SeedUserDataAsync(userId, seedData, cancellationToken);
        return Ok(new { message = $"Successfully imported {count} links.", count });
    }

    [HttpGet("scrape")]
    public async Task<ActionResult<UrlMetadataDto>> ScrapeUrlMetadata([FromQuery] string url, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return BadRequest("URL parameter is required.");
        }
        var metadata = await _metadataService.ScrapeMetadataAsync(url, cancellationToken);
        return Ok(metadata);
    }

    [HttpGet("check-duplicate")]
    public async Task<ActionResult<DuplicateCheckDto>> CheckDuplicate([FromQuery] string url, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var result = await _linkService.CheckDuplicateAsync(userId, url, cancellationToken);
        return Ok(result);
    }

    [HttpPost("check-status")]
    public async Task<ActionResult<LinkStatusDto>> CheckStatus([FromBody] CheckStatusRequest request, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var result = await _metadataService.CheckLinkStatusAsync(request.Url, request.LinkId, cancellationToken);
        await _linkService.RecordLinkStatusAsync(userId, result, cancellationToken);
        return Ok(result);
    }

    [HttpPost("{id:int}/summarize")]
    public async Task<ActionResult<LinkSummaryDto>> SummarizeLink(
        int id,
        [FromQuery] bool refresh = false,
        CancellationToken cancellationToken = default)
    {
        var userId = GetUserId();
        var summary = await _linkService.SummarizeLinkAsync(userId, id, refresh, cancellationToken);
        return Ok(summary);
    }

    [HttpPost("health-scan")]
    public async Task<ActionResult<HealthScanResultDto>> RunHealthScan(
        [FromBody] HealthScanRequest? request,
        CancellationToken cancellationToken = default)
    {
        var userId = GetUserId();
        var result = await _linkService.RunHealthScanAsync(
            userId,
            request?.CollectionId,
            request?.MaxLinks ?? 25,
            cancellationToken);
        return Ok(result);
    }

    [HttpGet("safety-check")]
    public ActionResult<UrlSafetyDto> CheckUrlSafety([FromQuery] string url)
    {
        var result = _metadataService.EvaluateUrlSafety(url);
        return Ok(result);
    }

    [HttpGet("semantic-search")]
    public async Task<ActionResult<List<SemanticSearchHitDto>>> SemanticSearch(
        [FromQuery] string q,
        [FromQuery] int limit = 24,
        CancellationToken cancellationToken = default)
    {
        var userId = GetUserId();
        var results = await _linkService.SemanticSearchAsync(userId, q, limit, cancellationToken);
        return Ok(results);
    }

    [HttpPost("bulk")]
    public async Task<ActionResult<BulkActionResultDto>> ExecuteBulkAction([FromBody] BulkLinkActionDto request, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var result = await _linkService.ExecuteBulkActionAsync(userId, request, cancellationToken);
        return Ok(result);
    }

    [HttpPost("batch-import")]
    public async Task<ActionResult<object>> BatchImport([FromBody] List<CreateLinkDto> links, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var count = await _linkService.ImportBatchLinksAsync(userId, links, cancellationToken);
        return Ok(new { message = $"Successfully imported {count} links.", count });
    }
}

public class CheckStatusRequest
{
    public int LinkId { get; set; }
    public string Url { get; set; } = string.Empty;
}

public class HealthScanRequest
{
    public int? CollectionId { get; set; }
    public int MaxLinks { get; set; } = 25;
}
