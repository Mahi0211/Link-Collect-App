using System.Threading.Channels;
using LinkCollect.Application.Common.Interfaces;

namespace LinkCollect.Infrastructure.Services;

public class LinkEnrichmentQueue : ILinkEnrichmentQueue
{
    private readonly Channel<int> _channel = Channel.CreateBounded<int>(new BoundedChannelOptions(512)
    {
        FullMode = BoundedChannelFullMode.DropWrite,
        SingleReader = true,
        SingleWriter = false
    });

    public ValueTask QueueLinkEnrichmentAsync(int linkId, CancellationToken cancellationToken = default)
    {
        if (linkId <= 0) return ValueTask.CompletedTask;
        _channel.Writer.TryWrite(linkId);
        return ValueTask.CompletedTask;
    }

    public IAsyncEnumerable<int> ReadAllAsync(CancellationToken cancellationToken) =>
        _channel.Reader.ReadAllAsync(cancellationToken);
}
