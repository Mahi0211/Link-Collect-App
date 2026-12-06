using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using LinkCollect.Application.Common.Exceptions;
using LinkCollect.Application.Common.Interfaces;
using LinkCollect.Application.DTOs.Links;

namespace LinkCollect.Application.Services;

public class MetadataService : IMetadataService
{
    private const int MaxRedirects = 5;
    private const int MaxHtmlBytes = 256 * 1024;
    private static readonly TimeSpan RegexTimeout = TimeSpan.FromMilliseconds(250);

    private static readonly SocketsHttpHandler SecureHandler = new()
    {
        AllowAutoRedirect = false,
        AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate | DecompressionMethods.Brotli,
        PooledConnectionLifetime = TimeSpan.FromMinutes(2),
        MaxConnectionsPerServer = 16,
        ConnectCallback = ValidateAndConnectAsync
    };

    private static readonly HttpClient HttpClient = CreateHttpClient();

    private static HttpClient CreateHttpClient()
    {
        var client = new HttpClient(SecureHandler)
        {
            Timeout = TimeSpan.FromSeconds(6)
        };
        client.DefaultRequestHeaders.Add("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 LinkCollectBot/1.0");
        client.DefaultRequestHeaders.Add("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8");
        client.DefaultRequestHeaders.Add("Accept-Language", "en-US,en;q=0.9");
        return client;
    }

    public async Task<UrlMetadataDto> ScrapeMetadataAsync(string rawUrl, CancellationToken cancellationToken = default)
    {
        var uri = ParseAndNormalizeExternalUri(rawUrl);
        await EnsurePublicTargetAsync(uri, cancellationToken);

        var cleanUrl = uri.AbsoluteUri;
        var domain = uri.Host.Replace("www.", "");

        var metadata = new UrlMetadataDto
        {
            Url = cleanUrl,
            Domain = domain,
            Title = FormatFallbackTitle(cleanUrl, domain),
            Favicon = null
        };

        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(5));

            var (response, finalUri) = await SendWithSafeRedirectsAsync(
                HttpMethod.Get,
                uri,
                cts.Token);

            using (response)
            {
                if (!response.IsSuccessStatusCode)
                {
                    return metadata;
                }

                var finalDomain = finalUri.Host.Replace("www.", "");
                metadata.Url = finalUri.AbsoluteUri;
                metadata.Domain = finalDomain;

                var contentType = response.Content.Headers.ContentType?.MediaType?.ToLowerInvariant() ?? "";
                if (!contentType.Contains("text/html") && !contentType.Contains("application/xhtml"))
                {
                    metadata.Title = $"{finalDomain} ({contentType})";
                    return metadata;
                }

                var html = await ReadBoundedHtmlAsync(response.Content, cts.Token);

                // Extract Title
                var title = ExtractMeta(html, @"<meta\s+property=[""']og:title[""']\s+content=[""']([^""']+)[""']",
                                         @"<meta\s+content=[""']([^""']+)[""']\s+property=[""']og:title[""']",
                                         @"<meta\s+name=[""']twitter:title[""']\s+content=[""']([^""']+)[""']",
                                         @"<title[^>]*>([^<]+)</title>");

                if (!string.IsNullOrWhiteSpace(title))
                {
                    metadata.Title = WebUtility.HtmlDecode(title.Trim());
                }

                // Extract Description
                var desc = ExtractMeta(html, @"<meta\s+property=[""']og:description[""']\s+content=[""']([^""']+)[""']",
                                            @"<meta\s+content=[""']([^""']+)[""']\s+property=[""']og:description[""']",
                                            @"<meta\s+name=[""']description[""']\s+content=[""']([^""']+)[""']",
                                            @"<meta\s+content=[""']([^""']+)[""']\s+name=[""']description[""']",
                                            @"<meta\s+name=[""']twitter:description[""']\s+content=[""']([^""']+)[""']");

                if (!string.IsNullOrWhiteSpace(desc))
                {
                    metadata.Description = WebUtility.HtmlDecode(desc.Trim());
                }

                // Extract Image / OpenGraph Banner
                var image = ExtractMeta(html,
                    @"<meta[^>]+(?:property|name)=[""'](?:og:image|og:image:secure_url|og:image:url|twitter:image|twitter:image:src)[""'][^>]+content=[""']([^""']+)[""']",
                    @"<meta[^>]+content=[""']([^""']+)[""'][^>]+(?:property|name)=[""'](?:og:image|og:image:secure_url|og:image:url|twitter:image|twitter:image:src)[""']",
                    @"<link[^>]+rel=[""']image_src[""'][^>]+href=[""']([^""']+)[""']",
                    @"<link[^>]+href=[""']([^""']+)[""'][^>]+rel=[""']image_src[""']");

                if (!string.IsNullOrWhiteSpace(image))
                {
                    metadata.Image = ResolveSafeHttpUrl(finalUri, WebUtility.HtmlDecode(image.Trim()));
                }

                // Extract Site Name
                var siteName = ExtractMeta(html, @"<meta\s+property=[""']og:site_name[""']\s+content=[""']([^""']+)[""']");
                if (!string.IsNullOrWhiteSpace(siteName))
                {
                    metadata.SiteName = WebUtility.HtmlDecode(siteName.Trim());
                }

                // Extract Custom Favicon if present
                var favicon = ExtractMeta(html, @"<link\s+[^>]*rel=[""'](?:shortcut\s+)?icon[""'][^>]*href=[""']([^""']+)[""']",
                                               @"<link\s+[^>]*href=[""']([^""']+)[""'][^>]*rel=[""'](?:shortcut\s+)?icon[""']");
                if (!string.IsNullOrWhiteSpace(favicon))
                {
                    metadata.Favicon = ResolveSafeHttpUrl(finalUri, WebUtility.HtmlDecode(favicon.Trim())) ?? metadata.Favicon;
                }

                // Extract Keywords for Suggested Tags
                var keywords = ExtractMeta(html, @"<meta\s+name=[""']keywords[""']\s+content=[""']([^""']+)[""']");
                if (!string.IsNullOrWhiteSpace(keywords))
                {
                    metadata.Keywords = keywords.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                        .Where(k => k.Length > 1 && k.Length < 30)
                        .Take(5)
                        .ToList();
                }
            }
        }
        catch (BadRequestException)
        {
            throw;
        }
        catch
        {
            // Gracefully fallback to domain-derived title for unreachable external sites
        }

        return metadata;
    }

    public async Task<LinkStatusDto> CheckLinkStatusAsync(string rawUrl, int linkId = 0, CancellationToken cancellationToken = default)
    {
        var uri = ParseAndNormalizeExternalUri(rawUrl);
        await EnsurePublicTargetAsync(uri, cancellationToken);

        var cleanUrl = uri.AbsoluteUri;
        var sw = Stopwatch.StartNew();

        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(5));

            var (response, _) = await SendWithSafeRedirectsAsync(HttpMethod.Head, uri, cts.Token);
            if (response.StatusCode == HttpStatusCode.MethodNotAllowed || response.StatusCode == HttpStatusCode.NotImplemented)
            {
                response.Dispose();
                (response, _) = await SendWithSafeRedirectsAsync(HttpMethod.Get, uri, cts.Token);
            }

            using (response)
            {
                sw.Stop();
                var statusCode = (int)response.StatusCode;
                var isAlive = statusCode >= 200 && statusCode < 400;

                return new LinkStatusDto
                {
                    LinkId = linkId,
                    Url = cleanUrl,
                    StatusCode = statusCode,
                    IsAlive = isAlive,
                    ResponseTimeMs = sw.ElapsedMilliseconds,
                    StatusText = isAlive ? "Active" : $"HTTP {statusCode}"
                };
            }
        }
        catch (BadRequestException)
        {
            throw;
        }
        catch (Exception ex)
        {
            sw.Stop();
            return new LinkStatusDto
            {
                LinkId = linkId,
                Url = cleanUrl,
                StatusCode = 0,
                IsAlive = false,
                ResponseTimeMs = sw.ElapsedMilliseconds,
                StatusText = ex is TaskCanceledException or OperationCanceledException ? "Timeout" : "Unreachable"
            };
        }
    }

    private static async Task<(HttpResponseMessage Response, Uri FinalUri)> SendWithSafeRedirectsAsync(
        HttpMethod initialMethod,
        Uri initialUri,
        CancellationToken cancellationToken)
    {
        var currentUri = initialUri;
        var currentMethod = initialMethod;

        for (var hop = 0; hop <= MaxRedirects; hop++)
        {
            await EnsurePublicTargetAsync(currentUri, cancellationToken);

            using var request = new HttpRequestMessage(currentMethod, currentUri);
            var response = await HttpClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);

            var status = (int)response.StatusCode;
            if (status is 301 or 302 or 303 or 307 or 308)
            {
                var location = response.Headers.Location;
                response.Dispose();

                if (location == null)
                {
                    throw new BadRequestException("Redirect response missing Location header.");
                }

                var nextUri = location.IsAbsoluteUri ? location : new Uri(currentUri, location);
                if (nextUri.Scheme != Uri.UriSchemeHttp && nextUri.Scheme != Uri.UriSchemeHttps)
                {
                    throw new BadRequestException("Redirect target must use http or https.");
                }
                if (!string.IsNullOrEmpty(nextUri.UserInfo))
                {
                    throw new BadRequestException("URLs containing embedded credentials are not allowed.");
                }

                // Enforce public-network check on redirect hop before opening socket
                await EnsurePublicTargetAsync(nextUri, cancellationToken);

                if (status is 301 or 302 or 303 && currentMethod == HttpMethod.Post)
                {
                    currentMethod = HttpMethod.Get;
                }

                currentUri = nextUri;
                continue;
            }

            return (response, currentUri);
        }

        throw new BadRequestException("Too many redirects while fetching URL.");
    }

    private static async ValueTask<Stream> ValidateAndConnectAsync(
        SocketsHttpConnectionContext context,
        CancellationToken cancellationToken)
    {
        var host = context.DnsEndPoint.Host;
        var addresses = await ResolveAndValidateAddressesAsync(host, cancellationToken);

        Exception? lastException = null;
        foreach (var address in addresses)
        {
            var socket = new Socket(address.AddressFamily, SocketType.Stream, ProtocolType.Tcp)
            {
                NoDelay = true
            };
            try
            {
                await socket.ConnectAsync(new IPEndPoint(address, context.DnsEndPoint.Port), cancellationToken);
                return new NetworkStream(socket, ownsSocket: true);
            }
            catch (Exception ex)
            {
                socket.Dispose();
                lastException = ex;
            }
        }

        throw new HttpRequestException($"Unable to connect to public host '{host}'.", lastException);
    }

    private static async Task EnsurePublicTargetAsync(Uri uri, CancellationToken cancellationToken)
    {
        if (IsBlockedHostname(uri.DnsSafeHost))
        {
            throw new BadRequestException("Access to local or private network addresses is not allowed.");
        }

        await ResolveAndValidateAddressesAsync(uri.DnsSafeHost, cancellationToken);
    }

    private static async Task<IPAddress[]> ResolveAndValidateAddressesAsync(string host, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(host) || IsBlockedHostname(host))
        {
            throw new BadRequestException("Access to local or private network addresses is not allowed.");
        }

        if (IPAddress.TryParse(host.Trim('[', ']'), out var literalIp))
        {
            if (IsBlockedIpAddress(literalIp))
            {
                throw new BadRequestException("Access to local or private network addresses is not allowed.");
            }
            return [literalIp];
        }

        IPAddress[] resolved;
        try
        {
            resolved = await Dns.GetHostAddressesAsync(host, cancellationToken);
        }
        catch (Exception)
        {
            // Let HTTP fetch fail gracefully as unreachable when DNS cannot resolve a public domain
            return [];
        }

        if (resolved.Length == 0)
        {
            throw new BadRequestException("Unable to resolve host address.");
        }

        // Block if ANY DNS record resolves to a private, loopback, link-local, or reserved IP
        if (resolved.Any(IsBlockedIpAddress))
        {
            throw new BadRequestException("Access to local or private network addresses is not allowed.");
        }

        return resolved;
    }

    private static bool IsBlockedHostname(string host)
    {
        var lower = host.Trim('[', ']').TrimEnd('.').ToLowerInvariant();
        if (string.IsNullOrEmpty(lower)) return true;

        return lower == "localhost"
            || lower.EndsWith(".localhost")
            || lower.EndsWith(".local")
            || lower.EndsWith(".internal")
            || lower == "metadata.google.internal"
            || lower == "metadata"
            || lower == "169.254.169.254";
    }

    private static bool IsBlockedIpAddress(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6)
        {
            address = address.MapToIPv4();
        }

        if (IPAddress.IsLoopback(address))
        {
            return true;
        }

        var bytes = address.GetAddressBytes();

        if (address.AddressFamily == AddressFamily.InterNetwork && bytes.Length == 4)
        {
            byte b0 = bytes[0], b1 = bytes[1], b2 = bytes[2];
            if (b0 == 0) return true;                                  // 0.0.0.0/8 ("This network")
            if (b0 == 10) return true;                                 // 10.0.0.0/8 (Private)
            if (b0 == 100 && b1 >= 64 && b1 <= 127) return true;       // 100.64.0.0/10 (CGNAT)
            if (b0 == 127) return true;                                // 127.0.0.0/8 (Loopback)
            if (b0 == 169 && b1 == 254) return true;                   // 169.254.0.0/16 (Link-local / IMDS)
            if (b0 == 172 && b1 >= 16 && b1 <= 31) return true;        // 172.16.0.0/12 (Private)
            if (b0 == 192 && b1 == 0 && b2 == 0) return true;          // 192.0.0.0/24 (IETF Protocol)
            if (b0 == 192 && b1 == 0 && b2 == 2) return true;          // 192.0.2.0/24 (TEST-NET-1)
            if (b0 == 192 && b1 == 168) return true;                   // 192.168.0.0/16 (Private)
            if (b0 == 198 && (b1 == 18 || b1 == 19)) return true;      // 198.18.0.0/15 (Benchmark)
            if (b0 == 198 && b1 == 51 && b2 == 100) return true;       // 198.51.100.0/24 (TEST-NET-2)
            if (b0 == 203 && b1 == 0 && b2 == 113) return true;        // 203.0.113.0/24 (TEST-NET-3)
            if (b0 >= 224) return true;                                // 224.0.0.0/4 Multicast & 240+/4 Reserved
            return false;
        }

        if (address.AddressFamily == AddressFamily.InterNetworkV6 && bytes.Length == 16)
        {
            if (address.Equals(IPAddress.IPv6Any) || address.Equals(IPAddress.IPv6Loopback))
            {
                return true;
            }
            if (address.IsIPv6LinkLocal || address.IsIPv6SiteLocal || address.IsIPv6Multicast)
            {
                return true;
            }
            // Unique Local Address fc00::/7
            if ((bytes[0] & 0xFE) == 0xFC)
            {
                return true;
            }
            // IPv4-compatible ::w.x.y.z (deprecated) or Discard prefix 100::/64
            if (bytes[0] == 0x01 && bytes[1] == 0x00)
            {
                return true;
            }
            // Documentation 2001:db8::/32
            if (bytes[0] == 0x20 && bytes[1] == 0x01 && bytes[2] == 0x0D && bytes[3] == 0xB8)
            {
                return true;
            }
            // 6to4 2002::/16 or NAT64 64:ff9b::/96 (might tunnel internal IPv4)
            if ((bytes[0] == 0x20 && bytes[1] == 0x02) ||
                (bytes[0] == 0x00 && bytes[1] == 0x64 && bytes[2] == 0xFF && bytes[3] == 0x9B))
            {
                return true;
            }
            return false;
        }

        return true;
    }

    private static async Task<string> ReadBoundedHtmlAsync(HttpContent content, CancellationToken cancellationToken)
    {
        await using var stream = await content.ReadAsStreamAsync(cancellationToken);
        var buffer = new byte[8192];
        using var ms = new MemoryStream();
        int totalRead = 0;

        while (totalRead < MaxHtmlBytes)
        {
            var toRead = Math.Min(buffer.Length, MaxHtmlBytes - totalRead);
            var read = await stream.ReadAsync(buffer.AsMemory(0, toRead), cancellationToken);
            if (read == 0) break;
            ms.Write(buffer, 0, read);
            totalRead += read;
        }

        return Encoding.UTF8.GetString(ms.ToArray());
    }

    private static Uri ParseAndNormalizeExternalUri(string? rawUrl)
    {
        if (string.IsNullOrWhiteSpace(rawUrl))
        {
            throw new BadRequestException("URL is required.");
        }

        var trimmed = rawUrl.Trim();
        var hasExplicitScheme = Regex.IsMatch(trimmed, @"^[a-zA-Z][a-zA-Z0-9+.-]*:", RegexOptions.None, RegexTimeout);
        var candidate = hasExplicitScheme ? trimmed : $"https://{trimmed}";

        if (!Uri.TryCreate(candidate, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) ||
            string.IsNullOrWhiteSpace(uri.Host))
        {
            throw new BadRequestException("URL must be a valid http or https address.");
        }

        if (!string.IsNullOrEmpty(uri.UserInfo))
        {
            throw new BadRequestException("URLs containing embedded credentials are not allowed.");
        }

        return uri;
    }

    private static string ExtractMeta(string html, params string[] patterns)
    {
        foreach (var pattern in patterns)
        {
            try
            {
                var match = Regex.Match(html, pattern, RegexOptions.IgnoreCase | RegexOptions.Singleline, RegexTimeout);
                if (match.Success && match.Groups.Count > 1 && !string.IsNullOrWhiteSpace(match.Groups[1].Value))
                {
                    return match.Groups[1].Value;
                }
            }
            catch (RegexMatchTimeoutException)
            {
                // Skip overly complex untrusted HTML snippets safely
            }
        }
        return string.Empty;
    }

    private static string? ResolveSafeHttpUrl(Uri baseUri, string relativeOrAbsolute)
    {
        Uri? resolved = null;
        if (relativeOrAbsolute.StartsWith("//", StringComparison.Ordinal))
        {
            Uri.TryCreate($"{baseUri.Scheme}:{relativeOrAbsolute}", UriKind.Absolute, out resolved);
        }
        else if (!Uri.TryCreate(relativeOrAbsolute, UriKind.Absolute, out resolved))
        {
            Uri.TryCreate(baseUri, relativeOrAbsolute, out resolved);
        }

        if (resolved != null &&
            (resolved.Scheme == Uri.UriSchemeHttp || resolved.Scheme == Uri.UriSchemeHttps) &&
            !string.IsNullOrWhiteSpace(resolved.Host))
        {
            return resolved.AbsoluteUri;
        }

        return null;
    }

    private static string FormatFallbackTitle(string url, string domain)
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

        if (string.IsNullOrWhiteSpace(domain)) return "Saved Link";
        return char.ToUpper(domain[0]) + domain.Substring(1);
    }

    private static readonly HashSet<string> SummaryStopWords = new(StringComparer.OrdinalIgnoreCase)
    {
        "the", "and", "for", "that", "with", "this", "from", "have", "are", "was", "were", "will",
        "your", "you", "about", "into", "more", "can", "all", "not", "but", "has", "had", "they",
        "their", "what", "which", "when", "where", "how", "why", "who", "our", "out", "use", "using",
        "also", "been", "being", "its", "it", "than", "then", "them", "these", "those", "such", "one",
        "two", "get", "make", "just", "over", "most", "some", "very", "only", "much", "many", "new",
        "here", "there", "each", "both", "could", "should", "would", "after", "before", "while"
    };

    private static readonly HashSet<string> RiskyPhishingKeywords = new(StringComparer.OrdinalIgnoreCase)
    {
        "verify-account", "secure-login", "signin-verify", "wallet-connect", "claim-airdrop", "password-reset", "suspended-account"
    };

    public UrlSafetyDto EvaluateUrlSafety(string url)
    {
        var dto = new UrlSafetyDto { Url = url?.Trim() ?? string.Empty };
        if (string.IsNullOrWhiteSpace(url) || !Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri))
        {
            dto.Status = "Warning";
            dto.Warnings.Add("URL syntax is malformed or invalid.");
            dto.Notes = string.Join(" ", dto.Warnings);
            return dto;
        }

        if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)
        {
            dto.Status = "Warning";
            dto.Warnings.Add($"Blocked or unsafe scheme '{uri.Scheme}'. Only HTTP/HTTPS links are safe.");
            dto.Notes = string.Join(" ", dto.Warnings);
            return dto;
        }

        var warnings = new List<string>();
        var isWarning = false;
        var host = uri.Host.ToLowerInvariant();

        if (!string.IsNullOrEmpty(uri.UserInfo) || uri.OriginalString.Contains('@', StringComparison.Ordinal) && uri.Authority.Contains('@', StringComparison.Ordinal))
        {
            isWarning = true;
            warnings.Add("URL contains embedded userinfo (@) credentials that can disguise destination hosts.");
        }

        if (IPAddress.TryParse(host, out _))
        {
            isWarning = true;
            warnings.Add("Links directly to a raw IP address instead of a verified domain name.");
        }

        if (host.Split('.', StringSplitOptions.RemoveEmptyEntries).Any(label => label.StartsWith("xn--", StringComparison.OrdinalIgnoreCase)))
        {
            isWarning = true;
            warnings.Add("Domain uses punycode (xn--) internationalization which can mimic lookalike brands.");
        }

        if (uri.Scheme == Uri.UriSchemeHttp)
        {
            warnings.Add("Uses unencrypted HTTP transport instead of HTTPS.");
        }

        var hostLabels = host.Split('.', StringSplitOptions.RemoveEmptyEntries);
        if (hostLabels.Length >= 5)
        {
            warnings.Add("Contains unusually deep subdomain nesting (" + hostLabels.Length + " levels).");
        }

        var pathAndQuery = (uri.AbsolutePath + uri.Query).ToLowerInvariant();
        if (pathAndQuery.Contains("redirect=http", StringComparison.Ordinal) ||
            pathAndQuery.Contains("url=http", StringComparison.Ordinal))
        {
            warnings.Add("Contains an open redirect query parameter forwarding elsewhere.");
        }

        if (RiskyPhishingKeywords.Any(kw => host.Contains(kw, StringComparison.Ordinal) || uri.AbsolutePath.ToLowerInvariant().Contains(kw, StringComparison.Ordinal)))
        {
            warnings.Add("Contains credential/phishing pattern keywords in domain or path.");
        }

        dto.Warnings = warnings;
        dto.Status = isWarning ? "Warning" : (warnings.Count > 0 ? "Caution" : "Safe");
        dto.Notes = warnings.Count > 0 ? string.Join(" ", warnings) : "No heuristic URL safety anomalies detected.";
        return dto;
    }

    public async Task<LinkSummaryDto> SummarizeUrlAsync(
        string rawUrl,
        int linkId = 0,
        string? fallbackTitle = null,
        string? fallbackNotes = null,
        CancellationToken cancellationToken = default)
    {
        var uri = ParseAndNormalizeExternalUri(rawUrl);
        await EnsurePublicTargetAsync(uri, cancellationToken);

        var title = fallbackTitle?.Trim() ?? string.Empty;
        var extractedDescription = string.Empty;
        var bodyText = string.Empty;

        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(5));

            var (response, _) = await SendWithSafeRedirectsAsync(HttpMethod.Get, uri, cts.Token);
            using (response)
            {
                if (response.IsSuccessStatusCode)
                {
                    var contentType = response.Content.Headers.ContentType?.MediaType?.ToLowerInvariant() ?? "";
                    if (contentType.Contains("text/html") || contentType.Contains("application/xhtml"))
                    {
                        var html = await ReadBoundedHtmlAsync(response.Content, cts.Token);

                        if (string.IsNullOrWhiteSpace(title))
                        {
                            title = WebUtility.HtmlDecode(ExtractMeta(html, @"<title[^>]*>([^<]+)</title>").Trim());
                        }

                        extractedDescription = WebUtility.HtmlDecode(ExtractMeta(
                            html,
                            @"<meta\s+property=[""']og:description[""']\s+content=[""']([^""']+)[""']",
                            @"<meta\s+name=[""']description[""']\s+content=[""']([^""']+)[""']").Trim());

                        bodyText = ExtractVisibleTextFromHtml(html);
                    }
                }
            }
        }
        catch (BadRequestException)
        {
            throw;
        }
        catch
        {
            // Fall back cleanly to title + notes when external site blocks scraping
        }

        var combinedSource = string.Join(". ", new[] { title, extractedDescription, bodyText, fallbackNotes }
            .Where(s => !string.IsNullOrWhiteSpace(s)));

        return BuildExtractiveSummary(linkId, uri.AbsoluteUri, combinedSource, title, uri.Host.Replace("www.", ""));
    }

    private static string ExtractVisibleTextFromHtml(string html)
    {
        if (string.IsNullOrWhiteSpace(html)) return string.Empty;

        var stripped = html;
        foreach (var pattern in new[]
        {
            @"<(script|style|noscript|svg|nav|header|footer|aside)[^>]*>.*?</\1>",
            @"<!--.*?-->"
        })
        {
            try
            {
                stripped = Regex.Replace(stripped, pattern, " ", RegexOptions.IgnoreCase | RegexOptions.Singleline, RegexTimeout);
            }
            catch (RegexMatchTimeoutException) { }
        }

        try
        {
            stripped = Regex.Replace(stripped, @"</?(p|div|li|h[1-6]|br|article|section)[^>]*>", ". ", RegexOptions.IgnoreCase, RegexTimeout);
            stripped = Regex.Replace(stripped, @"<[^>]+>", " ", RegexOptions.Singleline, RegexTimeout);
        }
        catch (RegexMatchTimeoutException) { }

        var decoded = WebUtility.HtmlDecode(stripped);
        try
        {
            decoded = Regex.Replace(decoded, @"\s+", " ", RegexOptions.None, RegexTimeout).Trim();
        }
        catch (RegexMatchTimeoutException) { }

        return decoded.Length > 12_000 ? decoded[..12_000] : decoded;
    }

    public static LinkSummaryDto BuildExtractiveSummary(int linkId, string cleanUrl, string sourceText, string fallbackTitle, string domain)
    {
        var words = Regex.Matches(sourceText.ToLowerInvariant(), @"[a-z0-9]{3,}")
            .Select(m => m.Value)
            .Where(w => !SummaryStopWords.Contains(w) && w.Length <= 24)
            .ToList();

        var totalWords = Regex.Matches(sourceText, @"\S+").Count;
        var readingMinutes = Math.Max(1, (int)Math.Ceiling(totalWords / 220.0));

        var termFreq = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        foreach (var word in words)
        {
            termFreq[word] = termFreq.TryGetValue(word, out var count) ? count + 1 : 1;
        }

        var topTopics = termFreq
            .OrderByDescending(kv => kv.Value)
            .ThenBy(kv => kv.Key, StringComparer.OrdinalIgnoreCase)
            .Select(kv => kv.Key)
            .Take(5)
            .ToList();

        var sentences = Regex.Split(sourceText, @"(?<=[.!?])\s+")
            .Select(s => s.Trim())
            .Where(s => s.Length >= 35 && s.Length <= 320 && !s.StartsWith("http", StringComparison.OrdinalIgnoreCase))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(40)
            .ToList();

        var selectedBullets = sentences
            .Select((sentence, idx) =>
            {
                var tokens = Regex.Matches(sentence.ToLowerInvariant(), @"[a-z0-9]{3,}")
                    .Select(m => m.Value)
                    .Where(t => !SummaryStopWords.Contains(t))
                    .Distinct()
                    .ToList();
                var tfidfLikeScore = tokens.Sum(t => termFreq.TryGetValue(t, out var freq) ? freq : 0) / Math.Max(1.0, Math.Sqrt(tokens.Count));
                var leadBoost = idx < 4 ? 1.25 : 1.0;
                return new { Index = idx, Sentence = sentence, Score = tfidfLikeScore * leadBoost };
            })
            .OrderByDescending(x => x.Score)
            .Take(3)
            .OrderBy(x => x.Index)
            .Select(x => x.Sentence)
            .ToList();

        string summaryText;
        if (selectedBullets.Count > 0)
        {
            summaryText = string.Join("\n", selectedBullets.Select(b => $"• {b}"));
        }
        else if (!string.IsNullOrWhiteSpace(fallbackTitle))
        {
            summaryText = $"• Saved resource from {domain}: {fallbackTitle}";
        }
        else
        {
            summaryText = $"• Saved bookmark hosted on {domain} ({cleanUrl}).";
        }

        return new LinkSummaryDto
        {
            LinkId = linkId,
            Url = cleanUrl,
            Summary = summaryText,
            KeyTopics = topTopics,
            ReadingMinutes = readingMinutes,
            SummarizedAt = DateTime.UtcNow,
            FromCache = false
        };
    }
}
