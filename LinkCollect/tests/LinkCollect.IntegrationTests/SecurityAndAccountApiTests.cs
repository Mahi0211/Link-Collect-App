using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using LinkCollect.Application.DTOs.Auth;
using LinkCollect.Application.DTOs.Chat;
using LinkCollect.Application.DTOs.Collections;
using LinkCollect.Application.DTOs.Friends;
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

    [Fact]
    public async Task SocialFeedAndCollectionRatings_ReturnsAttributionAndAggregates()
    {
        var (ownerClient, ownerAuth) = await CreateAuthenticatedUserAsync("feed_owner");
        var (friendClient, friendAuth) = await CreateAuthenticatedUserAsync("feed_friend");
        var (strangerClient, _) = await CreateAuthenticatedUserAsync("feed_stranger");

        // Send and accept friend request between owner and friend
        var reqRes = await friendClient.PostAsJsonAsync("/api/friends/requests", new SendFriendRequestDto
        {
            TargetIdentifier = ownerAuth.User.Username
        });
        Assert.Equal(HttpStatusCode.OK, reqRes.StatusCode);

        var pending = await ownerClient.GetFromJsonAsync<List<FriendRequestDto>>("/api/friends/requests");
        Assert.NotNull(pending);
        Assert.Single(pending!);

        var acceptRes = await ownerClient.PutAsync($"/api/friends/requests/{pending[0].Id}/accept", null);
        Assert.Equal(HttpStatusCode.NoContent, acceptRes.StatusCode);

        // Owner creates public collection + public link + private link; stranger creates public link
        var colRes = await ownerClient.PostAsJsonAsync("/api/collections", new CreateCollectionDto
        {
            CollectionName = "Curated Systems",
            Description = "Top architecture reads",
            IsPublic = true
        });
        Assert.Equal(HttpStatusCode.Created, colRes.StatusCode);
        var pubCol = await colRes.Content.ReadFromJsonAsync<CollectionDto>();
        Assert.NotNull(pubCol);

        var pubLinkRes = await ownerClient.PostAsJsonAsync("/api/links", new CreateLinkDto
        {
            Url = "https://example.org/distributed-systems",
            Title = "Distributed Systems Notes",
            CollectionId = pubCol!.Id,
            IsPublic = true
        });
        Assert.Equal(HttpStatusCode.Created, pubLinkRes.StatusCode);

        var privLinkRes = await ownerClient.PostAsJsonAsync("/api/links", new CreateLinkDto
        {
            Url = "https://example.org/private-secret",
            Title = "Private Diary",
            CollectionId = pubCol.Id,
            IsPublic = false
        });
        Assert.Equal(HttpStatusCode.Created, privLinkRes.StatusCode);

        var strangerLinkRes = await strangerClient.PostAsJsonAsync("/api/links", new CreateLinkDto
        {
            Url = "https://example.org/stranger-public",
            Title = "Stranger Public Link",
            IsPublic = true
        });
        Assert.Equal(HttpStatusCode.Created, strangerLinkRes.StatusCode);

        // Friend's feed should contain ONLY owner's public link with owner/collection attribution
        var feed = await friendClient.GetFromJsonAsync<List<SharedLinkDto>>("/api/social/feed?limit=10");
        Assert.NotNull(feed);
        Assert.Single(feed!);
        Assert.Equal("Distributed Systems Notes", feed[0].Title);
        Assert.Equal(ownerAuth.User.Username, feed[0].OwnerUsername);
        Assert.Equal("Curated Systems", feed[0].CollectionName);

        // Stranger's feed should be empty
        var strangerFeed = await strangerClient.GetFromJsonAsync<List<SharedLinkDto>>("/api/social/feed?limit=10");
        Assert.NotNull(strangerFeed);
        Assert.Empty(strangerFeed!);

        // Friend rates owner's public collection and gets updated aggregate counts
        var rateRes = await friendClient.PostAsJsonAsync($"/api/social/collections/{pubCol.Id}/rate", new RateCollectionDto
        {
            Score = 5,
            Review = "Crisp architecture resources!"
        });
        Assert.Equal(HttpStatusCode.OK, rateRes.StatusCode);
        var ratingDto = await rateRes.Content.ReadFromJsonAsync<CollectionRatingDto>();
        Assert.NotNull(ratingDto);
        Assert.Equal(5, ratingDto!.Score);
        Assert.Equal(5.0, ratingDto.AverageRating);
        Assert.Equal(1, ratingDto.TotalRatings);
        Assert.Equal(friendAuth.User.Username, ratingDto.Username);

        var ratingsList = await friendClient.GetFromJsonAsync<List<CollectionRatingDto>>($"/api/social/collections/{pubCol.Id}/ratings");
        Assert.NotNull(ratingsList);
        Assert.Single(ratingsList!);
        Assert.Equal("Crisp architecture resources!", ratingsList[0].Review);
    }

    [Fact]
    public async Task CheckDuplicateEndpoint_DetectsCanonicalAndYouTubeVariants()
    {
        var (client, _) = await CreateAuthenticatedUserAsync("dup_user");

        var createYt = await client.PostAsJsonAsync("/api/links", new CreateLinkDto
        {
            Url = "https://www.youtube.com/watch?v=abc123XYZ99",
            Title = "System Design Video"
        });
        Assert.Equal(HttpStatusCode.Created, createYt.StatusCode);

        var createReact = await client.PostAsJsonAsync("/api/links", new CreateLinkDto
        {
            Url = "https://www.react.dev/learn/",
            Title = "React Learn"
        });
        Assert.Equal(HttpStatusCode.Created, createReact.StatusCode);

        var ytDup = await client.GetFromJsonAsync<DuplicateCheckDto>(
            $"/api/links/check-duplicate?url={Uri.EscapeDataString("https://youtu.be/abc123XYZ99?si=abc")}");
        Assert.NotNull(ytDup);
        Assert.True(ytDup!.Exists);
        Assert.Equal("Same YouTube video", ytDup.MatchReason);

        var canonicalDup = await client.GetFromJsonAsync<DuplicateCheckDto>(
            $"/api/links/check-duplicate?url={Uri.EscapeDataString("http://react.dev/learn?utm_source=hn&gclid=123#hooks")}");
        Assert.NotNull(canonicalDup);
        Assert.True(canonicalDup!.Exists);
        Assert.Equal("Same canonical URL", canonicalDup.MatchReason);

        var freshUrl = await client.GetFromJsonAsync<DuplicateCheckDto>(
            $"/api/links/check-duplicate?url={Uri.EscapeDataString("https://react.dev/blog")}");
        Assert.NotNull(freshUrl);
        Assert.False(freshUrl!.Exists);
    }

    [Fact]
    public async Task NestedSubCollections_EnforceHierarchyCycleChecksAndReparenting()
    {
        var (ownerClient, _) = await CreateAuthenticatedUserAsync("nested_owner");
        var (otherClient, _) = await CreateAuthenticatedUserAsync("nested_other");

        var rootRes = await ownerClient.PostAsJsonAsync("/api/collections", new CreateCollectionDto
        {
            CollectionName = "Architecture"
        });
        Assert.Equal(HttpStatusCode.Created, rootRes.StatusCode);
        var root = await rootRes.Content.ReadFromJsonAsync<CollectionDto>();
        Assert.NotNull(root);

        var childRes = await ownerClient.PostAsJsonAsync("/api/collections", new CreateCollectionDto
        {
            CollectionName = "Backend Patterns",
            ParentCollectionId = root!.Id
        });
        Assert.Equal(HttpStatusCode.Created, childRes.StatusCode);
        var child = await childRes.Content.ReadFromJsonAsync<CollectionDto>();
        Assert.NotNull(child);
        Assert.Equal(root.Id, child!.ParentCollectionId);
        Assert.Equal("Architecture", child.ParentCollectionName);

        // Cross-tenant parent assignment must fail 404
        var idorChildRes = await otherClient.PostAsJsonAsync("/api/collections", new CreateCollectionDto
        {
            CollectionName = "Hijack Sub",
            ParentCollectionId = root.Id
        });
        Assert.Equal(HttpStatusCode.NotFound, idorChildRes.StatusCode);

        // Circular parenting (root -> child -> root) must fail 400
        var circularRes = await ownerClient.PutAsJsonAsync($"/api/collections/{root.Id}", new UpdateCollectionDto
        {
            ParentCollectionId = child.Id
        });
        Assert.Equal(HttpStatusCode.BadRequest, circularRes.StatusCode);

        // Deleting root promotes child to top-level safely
        var delRootRes = await ownerClient.DeleteAsync($"/api/collections/{root.Id}");
        Assert.Equal(HttpStatusCode.NoContent, delRootRes.StatusCode);

        var list = await ownerClient.GetFromJsonAsync<List<CollectionDto>>("/api/collections");
        Assert.NotNull(list);
        var promoted = Assert.Single(list!, c => c.Id == child.Id);
        Assert.Null(promoted.ParentCollectionId);
        Assert.Null(promoted.ParentCollectionName);
    }

    [Fact]
    public async Task SoftDeleteTrashLifecycle_HidesFromActiveQueriesRestoresAndPurgesCleanly()
    {
        var (client, _) = await CreateAuthenticatedUserAsync("trash_api_user");

        var createRes = await client.PostAsJsonAsync("/api/links", new CreateLinkDto
        {
            Url = "https://example.org/soft-delete-test",
            Title = "Soft Delete Target",
            CustomTags = ["cleanup"]
        });
        Assert.Equal(HttpStatusCode.Created, createRes.StatusCode);
        var created = await createRes.Content.ReadFromJsonAsync<LinkDto>();
        Assert.NotNull(created);

        // Soft delete
        var delRes = await client.DeleteAsync($"/api/links/{created!.Id}");
        Assert.Equal(HttpStatusCode.NoContent, delRes.StatusCode);

        var active = await client.GetFromJsonAsync<List<LinkDto>>("/api/links?view=everything");
        Assert.Empty(active!);

        var trash = await client.GetFromJsonAsync<List<LinkDto>>("/api/links/trash");
        var trashedItem = Assert.Single(trash!);
        Assert.Equal(created.Id, trashedItem.Id);
        Assert.True(trashedItem.IsDeleted);

        // Restore
        var restoreRes = await client.PostAsync($"/api/links/{created.Id}/restore", null);
        Assert.Equal(HttpStatusCode.OK, restoreRes.StatusCode);

        active = await client.GetFromJsonAsync<List<LinkDto>>("/api/links?view=everything");
        Assert.Single(active!);
        Assert.Empty((await client.GetFromJsonAsync<List<LinkDto>>("/api/links/trash"))!);

        // Permanent purge via bulk delete + empty trash
        var delAgain = await client.DeleteAsync($"/api/links/{created.Id}");
        Assert.Equal(HttpStatusCode.NoContent, delAgain.StatusCode);

        var emptyRes = await client.DeleteAsync("/api/links/trash");
        Assert.Equal(HttpStatusCode.OK, emptyRes.StatusCode);
        Assert.Empty((await client.GetFromJsonAsync<List<LinkDto>>("/api/links/trash"))!);
    }

    [Fact]
    public async Task AuthTokenRevocation_LogoutAndChangePassword_InvalidateOldJwtImmediately()
    {
        var (client, auth1) = await CreateAuthenticatedUserAsync("authv2_user");
        var initialToken = auth1.Token;

        // Change password returns a fresh rotated token & revokes initialToken
        var pwdRes = await client.PostAsJsonAsync("/api/auth/change-password", new ChangePasswordRequestDto
        {
            CurrentPassword = "Password123!",
            NewPassword = "NewStrongPassword!2027"
        });
        Assert.Equal(HttpStatusCode.OK, pwdRes.StatusCode);
        var rotatedAuth = await pwdRes.Content.ReadFromJsonAsync<AuthResponseDto>();
        Assert.NotNull(rotatedAuth);
        Assert.NotEqual(initialToken, rotatedAuth!.Token);

        // Old token must immediately fail with 401
        using var oldClient = _factory.CreateClient();
        oldClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", initialToken);
        var oldMeRes = await oldClient.GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.Unauthorized, oldMeRes.StatusCode);

        // New token works 200
        using var newClient = _factory.CreateClient();
        newClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", rotatedAuth.Token);
        var newMeRes = await newClient.GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.OK, newMeRes.StatusCode);

        // Logout / revoke all sessions invalidates rotatedAuth.Token too
        var logoutRes = await newClient.PostAsync("/api/auth/logout", null);
        Assert.Equal(HttpStatusCode.NoContent, logoutRes.StatusCode);

        var afterLogoutMeRes = await newClient.GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.Unauthorized, afterLogoutMeRes.StatusCode);
    }

    [Fact]
    public async Task EnrichmentSafetySummarizeHealthAndSemanticSearch_WorkEndToEndWithTenantIsolation()
    {
        var (client1, _) = await CreateAuthenticatedUserAsync("enrich_u1");
        var (client2, _) = await CreateAuthenticatedUserAsync("enrich_u2");

        // 1. Heuristic URL safety check flags suspicious punycode host without network call
        var safetyRes = await client1.GetAsync("/api/links/safety-check?url=" + Uri.EscapeDataString("https://xn--pple-43d.com/login"));
        Assert.Equal(HttpStatusCode.OK, safetyRes.StatusCode);
        var safetyDto = await safetyRes.Content.ReadFromJsonAsync<UrlSafetyDto>();
        Assert.NotNull(safetyDto);
        Assert.Equal("Warning", safetyDto!.Status);
        Assert.NotEmpty(safetyDto.Warnings);

        // 2. Saving a link automatically stores safety status + allows offline fallback summarization
        var createRes = await client1.PostAsJsonAsync("/api/links", new CreateLinkDto
        {
            Url = "https://xn--pple-43d.com/kubernetes-security-guide",
            Title = "Kubernetes Security & Authentication Checklist",
            Notes = "Protect cluster workloads, rotate API credentials, verify TLS certificates, and restrict privileged container capabilities in production Kubernetes environments."
        });
        Assert.Equal(HttpStatusCode.Created, createRes.StatusCode);
        var created = await createRes.Content.ReadFromJsonAsync<LinkDto>();
        Assert.NotNull(created);
        Assert.Equal("Warning", created!.SafetyStatus);

        // 3. Summarize link (caches on repeat call) + cross-tenant 404 isolation
        var sumRes = await client1.PostAsync($"/api/links/{created.Id}/summarize", null);
        Assert.Equal(HttpStatusCode.OK, sumRes.StatusCode);
        var summaryDto = await sumRes.Content.ReadFromJsonAsync<LinkSummaryDto>();
        Assert.NotNull(summaryDto);
        Assert.False(summaryDto!.FromCache);
        Assert.False(string.IsNullOrWhiteSpace(summaryDto.Summary));

        var cachedSumRes = await client1.PostAsync($"/api/links/{created.Id}/summarize", null);
        var cachedDto = await cachedSumRes.Content.ReadFromJsonAsync<LinkSummaryDto>();
        Assert.NotNull(cachedDto);
        Assert.True(cachedDto!.FromCache);

        var otherSummarizeRes = await client2.PostAsync($"/api/links/{created.Id}/summarize", null);
        Assert.Equal(HttpStatusCode.NotFound, otherSummarizeRes.StatusCode);

        // 4. Semantic search expands synonyms (k8s -> kubernetes) and stays tenant-isolated
        var semanticRes1 = await client1.GetFromJsonAsync<List<SemanticSearchHitDto>>("/api/links/semantic-search?q=k8s+security");
        Assert.NotNull(semanticRes1);
        Assert.Contains(semanticRes1!, hit => hit.Link.Id == created.Id);

        var semanticRes2 = await client2.GetFromJsonAsync<List<SemanticSearchHitDto>>("/api/links/semantic-search?q=k8s+security");
        Assert.NotNull(semanticRes2);
        Assert.Empty(semanticRes2!);

        // 5. Health scan runs against reserved .invalid host cleanly and persists IsAlive=false
        var invalidLinkRes = await client1.PostAsJsonAsync("/api/links", new CreateLinkDto
        {
            Url = "https://nonexistent.invalid/health-check-probe",
            Title = "Unreachable Probe"
        });
        Assert.Equal(HttpStatusCode.Created, invalidLinkRes.StatusCode);

        var scanRes = await client1.PostAsync("/api/links/health-scan?maxLinks=5", null);
        Assert.Equal(HttpStatusCode.OK, scanRes.StatusCode);
        var scanDto = await scanRes.Content.ReadFromJsonAsync<HealthScanResultDto>();
        Assert.NotNull(scanDto);
        Assert.True(scanDto!.CheckedCount >= 1);
    }

    [Fact]
    public async Task DirectChat_ConfirmedFriendsExchangeMessagesAndNonFriendsAreBlocked()
    {
        var (aliceClient, aliceAuth) = await CreateAuthenticatedUserAsync("chatalice");
        var (bobClient, bobAuth) = await CreateAuthenticatedUserAsync("chatbob");
        var (strangerClient, _) = await CreateAuthenticatedUserAsync("chatstranger");

        // 1. Before becoming friends, Alice cannot message Bob
        var blockedSendRes = await aliceClient.PostAsJsonAsync("/api/chat/messages", new SendMessageRequestDto
        {
            ReceiverId = bobAuth.User.Id,
            Content = "Hello before friendship"
        });
        Assert.Equal(HttpStatusCode.NotFound, blockedSendRes.StatusCode);

        // 2. Establish friendship between Alice and Bob
        var reqRes = await aliceClient.PostAsJsonAsync("/api/friends/requests", new SendFriendRequestDto
        {
            TargetIdentifier = bobAuth.User.Username
        });
        reqRes.EnsureSuccessStatusCode();
        var friendReq = await reqRes.Content.ReadFromJsonAsync<FriendRequestDto>();
        Assert.NotNull(friendReq);

        var acceptRes = await bobClient.PutAsync($"/api/friends/requests/{friendReq!.Id}/accept", null);
        Assert.Equal(HttpStatusCode.NoContent, acceptRes.StatusCode);

        // 3. Alice sends a message + shared URL to Bob
        var sendRes = await aliceClient.PostAsJsonAsync("/api/chat/messages", new SendMessageRequestDto
        {
            ReceiverId = bobAuth.User.Id,
            Content = "Here is the SignalR architecture guide!",
            SharedUrl = "https://learn.microsoft.com/aspnet/core/signalr/",
            SharedTitle = "SignalR Docs"
        });
        Assert.Equal(HttpStatusCode.Created, sendRes.StatusCode);

        // 4. Bob sees unread count = 1, reads messages, marks read
        var unreadRes = await bobClient.GetFromJsonAsync<UnreadCountDto>("/api/chat/unread-count");
        Assert.NotNull(unreadRes);
        Assert.Equal(1, unreadRes!.Count);

        var historyRes = await bobClient.GetFromJsonAsync<List<DirectMessageDto>>($"/api/chat/messages/{aliceAuth.User.Id}");
        Assert.NotNull(historyRes);
        var message = Assert.Single(historyRes!);
        Assert.Equal("SignalR Docs", message.SharedTitle);

        var markRes = await bobClient.PostAsync($"/api/chat/messages/{aliceAuth.User.Id}/read", null);
        Assert.Equal(HttpStatusCode.OK, markRes.StatusCode);

        var afterReadRes = await bobClient.GetFromJsonAsync<UnreadCountDto>("/api/chat/unread-count");
        Assert.Equal(0, afterReadRes!.Count);

        // 5. Stranger cannot inspect Alice-Bob conversation or message either user
        var strangerHistoryRes = await strangerClient.GetAsync($"/api/chat/messages/{aliceAuth.User.Id}");
        Assert.Equal(HttpStatusCode.NotFound, strangerHistoryRes.StatusCode);

        // 6. Unmatched API routes must return 404 NotFound (never fall through to SPA HTML 405)
        var unmatchedApiPost = await aliceClient.PostAsJsonAsync("/api/nonexistent-route-probe", new { test = 1 });
        Assert.Equal(HttpStatusCode.NotFound, unmatchedApiPost.StatusCode);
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
