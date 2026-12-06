using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using LinkCollect.Application.DTOs.Auth;
using LinkCollect.Application.DTOs.Collections;
using LinkCollect.Application.DTOs.Links;

namespace LinkCollect.IntegrationTests;

public class SecurityAndAccountApiTests : IClassFixture<LinkCollectWebApplicationFactory>
{
    private readonly LinkCollectWebApplicationFactory _factory;

    public SecurityAndAccountApiTests(LinkCollectWebApplicationFactory factory)
    {
        _factory = factory;
    }

    private async Task<(HttpClient Client, AuthResponseDto Auth)> CreateAuthenticatedUserAsync(string prefix, string password = "Password123!")
    {
        var anonClient = _factory.CreateClient();
        var id = Guid.NewGuid().ToString("N")[..8];
        var registerRes = await anonClient.PostAsJsonAsync("/api/auth/register", new RegisterRequestDto
        {
            Name = $"{prefix} {id}",
            Email = $"{prefix}_{id}@example.com",
            Username = $"{prefix}_{id}",
            Password = password
        });
        registerRes.EnsureSuccessStatusCode();
        var auth = await registerRes.Content.ReadFromJsonAsync<AuthResponseDto>();
        Assert.NotNull(auth);

        var authedClient = _factory.CreateClient();
        authedClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth.Token);
        return (authedClient, auth);
    }

    [Fact]
    public async Task GetPublicCollection_ByNumericId_Returns404NotFound()
    {
        var (client, _) = await CreateAuthenticatedUserAsync("pubid");
        var colRes = await client.PostAsJsonAsync("/api/collections", new CreateCollectionDto
        {
            CollectionName = "Public Vault",
            IsPublic = true
        });
        Assert.Equal(HttpStatusCode.Created, colRes.StatusCode);
        var col = await colRes.Content.ReadFromJsonAsync<CollectionDto>();
        Assert.NotNull(col);

        var anonClient = _factory.CreateClient();
        var numericRes = await anonClient.GetAsync($"/api/collections/public/{col.Id}");
        Assert.Equal(HttpStatusCode.NotFound, numericRes.StatusCode);

        var slugRes = await anonClient.GetAsync($"/api/collections/public/{col.ShareSlug}");
        Assert.Equal(HttpStatusCode.OK, slugRes.StatusCode);
    }

    [Fact]
    public async Task ToggleCollectionPrivateThenPublic_RevokesAndRegeneratesShareSlug()
    {
        var (client, _) = await CreateAuthenticatedUserAsync("revokeslug");
        var createRes = await client.PostAsJsonAsync("/api/collections", new CreateCollectionDto
        {
            CollectionName = "Toggle Folder",
            IsPublic = true
        });
        var created = await createRes.Content.ReadFromJsonAsync<CollectionDto>();
        Assert.NotNull(created);
        var originalSlug = created.ShareSlug;
        Assert.False(string.IsNullOrWhiteSpace(originalSlug));

        var makePrivateRes = await client.PutAsJsonAsync($"/api/collections/{created.Id}", new UpdateCollectionDto
        {
            IsPublic = false
        });
        Assert.Equal(HttpStatusCode.OK, makePrivateRes.StatusCode);

        var anonClient = _factory.CreateClient();
        var revokedGet = await anonClient.GetAsync($"/api/collections/public/{originalSlug}");
        Assert.Equal(HttpStatusCode.NotFound, revokedGet.StatusCode);

        var makePublicRes = await client.PutAsJsonAsync($"/api/collections/{created.Id}", new UpdateCollectionDto
        {
            IsPublic = true
        });
        var reopened = await makePublicRes.Content.ReadFromJsonAsync<CollectionDto>();
        Assert.NotNull(reopened);
        Assert.False(string.IsNullOrWhiteSpace(reopened.ShareSlug));
        Assert.NotEqual(originalSlug, reopened.ShareSlug);

        var staleGet = await anonClient.GetAsync($"/api/collections/public/{originalSlug}");
        Assert.Equal(HttpStatusCode.NotFound, staleGet.StatusCode);

        var newGet = await anonClient.GetAsync($"/api/collections/public/{reopened.ShareSlug}");
        Assert.Equal(HttpStatusCode.OK, newGet.StatusCode);
    }

    [Fact]
    public async Task CreateLink_OtherUsersCollectionId_Returns404NotFound()
    {
        var (ownerClient, _) = await CreateAuthenticatedUserAsync("owner");
        var colRes = await ownerClient.PostAsJsonAsync("/api/collections", new CreateCollectionDto
        {
            CollectionName = "Owner Private Folder",
            IsPublic = false
        });
        var ownerCol = await colRes.Content.ReadFromJsonAsync<CollectionDto>();
        Assert.NotNull(ownerCol);

        var (attackerClient, _) = await CreateAuthenticatedUserAsync("attacker");
        var attackRes = await attackerClient.PostAsJsonAsync("/api/links", new CreateLinkDto
        {
            Url = "https://example.com/idor",
            Title = "IDOR Test",
            CollectionId = ownerCol.Id
        });

        Assert.Equal(HttpStatusCode.NotFound, attackRes.StatusCode);
    }

    [Fact]
    public async Task CreateLink_UnsafeJavascriptScheme_Returns400BadRequest()
    {
        var (client, _) = await CreateAuthenticatedUserAsync("xssurl");
        var res = await client.PostAsJsonAsync("/api/links", new CreateLinkDto
        {
            Url = "javascript:alert(document.cookie)",
            Title = "XSS Payload"
        });

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Theory]
    [InlineData("http://localhost:5070/api/health")]
    [InlineData("http://127.0.0.1/admin")]
    [InlineData("http://169.254.169.254/latest/meta-data/")]
    [InlineData("http://10.0.0.1/")]
    public async Task ScrapeMetadata_InternalOrCloudMetadataUrl_Returns400BadRequest(string targetUrl)
    {
        var (client, _) = await CreateAuthenticatedUserAsync("ssrf");
        var res = await client.GetAsync($"/api/links/scrape?url={Uri.EscapeDataString(targetUrl)}");
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task SearchUsers_ResponseDoesNotLeakEmails()
    {
        var (_, targetAuth) = await CreateAuthenticatedUserAsync("searchtarget");
        var (searcherClient, _) = await CreateAuthenticatedUserAsync("searcher");

        var res = await searcherClient.GetAsync($"/api/friends/search?q={Uri.EscapeDataString(targetAuth.User.Username)}");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var json = await res.Content.ReadAsStringAsync();
        Assert.Contains(targetAuth.User.Username, json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(targetAuth.User.Email, json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task DeleteAccount_WrongPassword_Returns400AndAccountStillWorks()
    {
        var (client, auth) = await CreateAuthenticatedUserAsync("keepacct", "CorrectPass1!");

        using var deleteReq = new HttpRequestMessage(HttpMethod.Delete, "/api/auth/account")
        {
            Content = new StringContent(
                JsonSerializer.Serialize(new { password = "WrongPassword!", confirmText = "DELETE" }),
                Encoding.UTF8,
                "application/json")
        };

        var deleteRes = await client.SendAsync(deleteReq);
        Assert.Equal(HttpStatusCode.BadRequest, deleteRes.StatusCode);

        var profileRes = await client.GetAsync("/api/auth/profile");
        Assert.Equal(HttpStatusCode.OK, profileRes.StatusCode);

        var anonClient = _factory.CreateClient();
        var loginRes = await anonClient.PostAsJsonAsync("/api/auth/login", new LoginRequestDto
        {
            Identifier = auth.User.Email,
            Password = "CorrectPass1!"
        });
        Assert.Equal(HttpStatusCode.OK, loginRes.StatusCode);
    }

    [Fact]
    public async Task DeleteAccount_ValidPassword_RemovesUserAndOwnedDataAndBlocksFutureLogin()
    {
        var (client, auth) = await CreateAuthenticatedUserAsync("delacct", "DeleteMe1!");

        var colRes = await client.PostAsJsonAsync("/api/collections", new CreateCollectionDto
        {
            CollectionName = "Doomed Folder",
            IsPublic = true
        });
        var col = await colRes.Content.ReadFromJsonAsync<CollectionDto>();
        Assert.NotNull(col);

        await client.PostAsJsonAsync("/api/links", new CreateLinkDto
        {
            Url = "https://example.com/doomed",
            Title = "Doomed Link",
            CollectionId = col.Id,
            IsPublic = true
        });

        using var deleteReq = new HttpRequestMessage(HttpMethod.Delete, "/api/auth/account")
        {
            Content = new StringContent(
                JsonSerializer.Serialize(new { password = "DeleteMe1!", confirmText = "DELETE" }),
                Encoding.UTF8,
                "application/json")
        };

        var deleteRes = await client.SendAsync(deleteReq);
        Assert.Equal(HttpStatusCode.NoContent, deleteRes.StatusCode);

        var loginRes = await _factory.CreateClient().PostAsJsonAsync("/api/auth/login", new LoginRequestDto
        {
            Identifier = auth.User.Email,
            Password = "DeleteMe1!"
        });
        Assert.Equal(HttpStatusCode.Unauthorized, loginRes.StatusCode);

        var publicShareRes = await _factory.CreateClient().GetAsync($"/api/collections/public/{col.ShareSlug}");
        Assert.Equal(HttpStatusCode.NotFound, publicShareRes.StatusCode);
    }

    [Fact]
    public async Task TagRenameMergeAndDelete_WithBulkRemoveTag_WorksEndToEnd()
    {
        var (client, _) = await CreateAuthenticatedUserAsync("tagops");

        var l1Res = await client.PostAsJsonAsync("/api/links", new CreateLinkDto
        {
            Url = "https://example.com/tag-a",
            Title = "Tag Link A",
            CustomTags = new List<string> { "js", "docs" }
        });
        var l2Res = await client.PostAsJsonAsync("/api/links", new CreateLinkDto
        {
            Url = "https://example.com/tag-b",
            Title = "Tag Link B",
            CustomTags = new List<string> { "javascript", "js" }
        });
        Assert.Equal(HttpStatusCode.Created, l1Res.StatusCode);
        Assert.Equal(HttpStatusCode.Created, l2Res.StatusCode);
        var linkA = await l1Res.Content.ReadFromJsonAsync<LinkDto>();
        var linkB = await l2Res.Content.ReadFromJsonAsync<LinkDto>();
        Assert.NotNull(linkA);
        Assert.NotNull(linkB);

        // Merge "js" into "javascript"
        var mergeRes = await client.PutAsJsonAsync("/api/tags/rename", new RenameOrMergeTagDto
        {
            SourceTag = "js",
            TargetTag = "javascript"
        });
        Assert.Equal(HttpStatusCode.OK, mergeRes.StatusCode);
        var mergePayload = await mergeRes.Content.ReadFromJsonAsync<TagRenameResultDto>();
        Assert.NotNull(mergePayload);
        Assert.True(mergePayload.MergedIntoExisting);

        // Bulk removeTag on linkA ("javascript")
        var bulkRemoveRes = await client.PostAsJsonAsync("/api/links/bulk", new BulkLinkActionDto
        {
            LinkIds = new List<int> { linkA.Id },
            Action = "removeTag",
            Tag = "javascript"
        });
        Assert.Equal(HttpStatusCode.OK, bulkRemoveRes.StatusCode);

        var tagsAfterBulk = await client.GetFromJsonAsync<List<TagSummaryDto>>("/api/tags");
        Assert.NotNull(tagsAfterBulk);
        var jsTag = tagsAfterBulk.FirstOrDefault(t => t.Name == "javascript");
        Assert.NotNull(jsTag);
        Assert.Equal(1, jsTag.Count);

        // Delete "docs" tag
        var deleteTagRes = await client.DeleteAsync("/api/tags?name=docs");
        Assert.Equal(HttpStatusCode.OK, deleteTagRes.StatusCode);

        var refreshedLinkA = await client.GetFromJsonAsync<LinkDto>($"/api/links/{linkA.Id}");
        Assert.NotNull(refreshedLinkA);
        Assert.Empty(refreshedLinkA.CustomTags);
    }

    [Fact]
    public async Task PagedLinksEndpoint_PaginatesAndPreservesLegacyLinksList()
    {
        var (client, _) = await CreateAuthenticatedUserAsync("paged_user");

        var titles = new[] { "Delta Item", "Alpha Item", "Charlie Item", "Bravo Item" };
        foreach (var title in titles)
        {
            var createRes = await client.PostAsJsonAsync("/api/links", new CreateLinkDto
            {
                Url = $"https://{title.Split(' ')[0].ToLowerInvariant()}.example.com",
                Title = title
            });
            Assert.Equal(HttpStatusCode.Created, createRes.StatusCode);
        }

        // Archived link should not appear in default "all" view
        var archivedRes = await client.PostAsJsonAsync("/api/links", new CreateLinkDto
        {
            Url = "https://archived.example.com",
            Title = "Zed Archived",
            IsArchived = true
        });
        Assert.Equal(HttpStatusCode.Created, archivedRes.StatusCode);

        var page1 = await client.GetFromJsonAsync<PagedResult<LinkDto>>("/api/links/paged?page=1&pageSize=2&sort=alphabetical");
        Assert.NotNull(page1);
        Assert.Equal(4, page1!.TotalCount);
        Assert.Equal(2, page1.TotalPages);
        Assert.Equal(1, page1.Page);
        Assert.Equal(2, page1.PageSize);
        Assert.False(page1.HasPreviousPage);
        Assert.True(page1.HasNextPage);
        Assert.Equal(new[] { "Alpha Item", "Bravo Item" }, page1.Items.Select(l => l.Title).ToArray());

        var page2 = await client.GetFromJsonAsync<PagedResult<LinkDto>>("/api/links/paged?page=2&pageSize=2&sort=alphabetical");
        Assert.NotNull(page2);
        Assert.True(page2!.HasPreviousPage);
        Assert.False(page2.HasNextPage);
        Assert.Equal(new[] { "Charlie Item", "Delta Item" }, page2.Items.Select(l => l.Title).ToArray());

        // Clamping check
        var clamped = await client.GetFromJsonAsync<PagedResult<LinkDto>>("/api/links/paged?page=0&pageSize=999");
        Assert.NotNull(clamped);
        Assert.Equal(1, clamped!.Page);
        Assert.Equal(100, clamped.PageSize);
        Assert.Equal(4, clamped.Items.Count);

        // Legacy endpoint remains backwards-compatible List<LinkDto>
        var legacyList = await client.GetFromJsonAsync<List<LinkDto>>("/api/links");
        Assert.NotNull(legacyList);
        Assert.Equal(4, legacyList!.Count);
    }
}

public class EnvironmentAndRateLimitApiTests
{
    [Fact]
    public async Task OpenApi_InProductionEnvironment_Returns404NotFound()
    {
        using var prodFactory = new ProductionEnvironmentWebApplicationFactory();
        var client = prodFactory.CreateClient();

        var openApiRes = await client.GetAsync("/openapi/v1.json");
        Assert.Equal(HttpStatusCode.NotFound, openApiRes.StatusCode);
    }

    [Fact]
    public async Task Login_ExceedingStrictAuthRateLimit_Returns429TooManyRequests()
    {
        using var rateLimitedFactory = new RateLimitedWebApplicationFactory();
        var client = rateLimitedFactory.CreateClient();

        HttpResponseMessage? lastResponse = null;
        for (var i = 0; i < 15; i++)
        {
            lastResponse = await client.PostAsJsonAsync("/api/auth/login", new LoginRequestDto
            {
                Identifier = "nonexistent@example.com",
                Password = "WrongPassword1!"
            });
        }

        Assert.NotNull(lastResponse);
        Assert.Equal(HttpStatusCode.TooManyRequests, lastResponse!.StatusCode);
    }
}
