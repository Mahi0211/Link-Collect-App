namespace LinkCollect.Application.Common.Interfaces;

public interface ILinkEnrichmentQueue
{
    ValueTask QueueLinkEnrichmentAsync(int linkId, CancellationToken cancellationToken = default);
}
