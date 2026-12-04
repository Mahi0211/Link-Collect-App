using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Application.DTOs.Links;

namespace LinkCollect.Api.Controllers;

[Authorize]
public class TagsController : BaseApiController
{
    private readonly ILinkService _linkService;

    public TagsController(ILinkService linkService)
    {
        _linkService = linkService;
    }

    [HttpGet]
    public async Task<ActionResult<List<TagSummaryDto>>> GetTags(CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var tags = await _linkService.GetUserTagsAsync(userId, cancellationToken);
        return Ok(tags);
    }

    [HttpPut("rename")]
    public async Task<ActionResult<TagRenameResultDto>> RenameOrMergeTag([FromBody] RenameOrMergeTagDto request, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var result = await _linkService.RenameOrMergeTagAsync(userId, request, cancellationToken);
        return Ok(result);
    }

    [HttpDelete]
    public async Task<ActionResult<TagDeleteResultDto>> DeleteTag([FromQuery] string name, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        var result = await _linkService.DeleteTagAsync(userId, name, cancellationToken);
        return Ok(result);
    }
}
