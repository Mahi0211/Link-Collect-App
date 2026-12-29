const API_BASE = import.meta.env.VITE_API_URL || (
  typeof window !== 'undefined' && window.location.port === '5173'
    ? 'http://localhost:5070/api'
    : '/api'
);

export function clearUserSession() {
  const keysToRemove = [
    'linkapp-token',
    'linkapp-user',
    'linkapp-custom-collections',
    'linkapp-favorites',
    'linkapp-readlater',
    'linkapp-archive',
    'linkapp-link-metadata',
  ];
  keysToRemove.forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore localStorage removal errors */
    }
  });
}

class ApiClient {
  getToken() {
    return localStorage.getItem('linkapp-token');
  }

  isAuthenticated() {
    return Boolean(this.getToken());
  }

  setToken(token) {
    if (token) {
      localStorage.setItem('linkapp-token', token);
    } else {
      localStorage.removeItem('linkapp-token');
    }
  }

  async request(endpoint, options = {}) {
    const token = this.getToken();
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const config = {
      cache: 'no-store',
      ...options,
      headers,
    };

    try {
      const response = await fetch(`${API_BASE}${endpoint}`, config);

      if (response.status === 401 && endpoint !== '/auth/login' && endpoint !== '/auth/account') {
        // Token expired or invalid - clear entire user session
        clearUserSession();
        window.dispatchEvent(new Event('linkapp-unauthorized'));
        throw new Error('Session expired. Please log in again.');
      }

      if (response.status === 204) {
        return null;
      }

      const contentType = response.headers.get('content-type') || '';
      const rawText = await response.text().catch(() => '');
      let data = null;
      if (rawText) {
        if (contentType.includes('application/json') || rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
          try {
            data = JSON.parse(rawText);
          } catch {
            data = null;
          }
        } else if (response.ok) {
          throw new Error(`API endpoint '${endpoint}' returned non-JSON content. Ensure the latest LinkCollect backend server is running.`);
        }
      }

      if (!response.ok) {
        let errorMsg = data?.message;
        if (!errorMsg && data?.errors && typeof data.errors === 'object') {
          const flatErrors = Object.values(data.errors).flat().filter(Boolean);
          if (flatErrors.length > 0) {
            errorMsg = flatErrors.join('; ');
          }
        }
        if (!errorMsg && data?.title) {
          errorMsg = data.title;
        }
        if (!errorMsg && response.status === 405) {
          errorMsg = 'Chat API endpoint unavailable (HTTP 405). Restart the LinkCollect backend server with the latest build.';
        }
        if (!errorMsg) {
          errorMsg = `Request failed with status ${response.status}`;
        }
        throw new Error(errorMsg);
      }

      return data;
    } catch (err) {
      console.warn(`[API] Error on ${endpoint}:`, err.message);
      throw err;
    }
  }

  // Auth Endpoints
  async login(identifier, password) {
    const res = await this.request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    if (res?.token) {
      this.setToken(res.token);
    }
    return res;
  }

  async register(data) {
    const res = await this.request('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    if (res?.token) {
      this.setToken(res.token);
    }
    return res;
  }

  async getMe() {
    return await this.request('/auth/me');
  }

  async getProfile() {
    return await this.request('/auth/profile');
  }

  async updateProfile(profileData) {
    const res = await this.request('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(profileData),
    });
    const raw = localStorage.getItem('linkapp-user');
    if (raw) {
      try {
        const current = JSON.parse(raw);
        localStorage.setItem(
          'linkapp-user',
          JSON.stringify({
            ...current,
            name: res?.name || current.name,
            username: res?.username || current.username,
            roleTitle: res?.roleTitle,
            location: res?.location,
            bio: res?.bio,
            avatarUrl: res?.avatarUrl,
            coverUrl: res?.coverUrl,
            socialLinksJson: res?.socialLinksJson,
          })
        );
      } catch {
        /* ignore localStorage update errors */
      }
    }
    return res;
  }

  async checkUsername(username) {
    return await this.request(`/auth/check-username?username=${encodeURIComponent(username)}`);
  }

  async logoutSession() {
    const token = this.getToken();
    if (!token) return;
    this.setToken(null);
    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
    } catch {
      /* ignore network errors during session cleanup */
    }
  }

  async changePassword(currentPassword, newPassword) {
    const res = await this.request('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (res?.token) {
      this.setToken(res.token);
    }
    return res;
  }

  async deleteAccount(password, confirmText = 'DELETE') {
    return await this.request('/auth/account', {
      method: 'DELETE',
      body: JSON.stringify({ password, confirmText }),
    });
  }

  // Collections Endpoints
  async getCollections() {
    return await this.request('/collections');
  }

  async createCollection(collectionData) {
    const payload = typeof collectionData === 'string'
      ? { collectionName: collectionData, isPublic: false }
      : collectionData;
    return await this.request('/collections', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateCollection(id, updateData) {
    const payload = typeof updateData === 'string'
      ? { collectionName: updateData }
      : updateData;
    return await this.request(`/collections/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async deleteCollection(id) {
    return await this.request(`/collections/${id}`, {
      method: 'DELETE',
    });
  }

  // Friends & Social Endpoints
  async getFriends() {
    return await this.request('/friends');
  }

  async getPendingFriendRequests() {
    return await this.request('/friends/requests');
  }

  async sendFriendRequest(targetIdentifier) {
    return await this.request('/friends/requests', {
      method: 'POST',
      body: JSON.stringify({ targetIdentifier }),
    });
  }

  async acceptFriendRequest(id) {
    return await this.request(`/friends/requests/${id}/accept`, {
      method: 'PUT',
    });
  }

  async rejectFriendRequest(id) {
    return await this.request(`/friends/requests/${id}/reject`, {
      method: 'PUT',
    });
  }

  async removeFriend(friendUserId) {
    return await this.request(`/friends/${friendUserId}`, {
      method: 'DELETE',
    });
  }

  async searchUsers(query) {
    return await this.request(`/friends/search?q=${encodeURIComponent(query)}`);
  }

  async getFriendPublicCollections(friendId) {
    return await this.request(`/social/friends/${friendId}/collections`);
  }

  async getPublicCollectionDetails(collectionId) {
    return await this.request(`/social/collections/${collectionId}`);
  }

  async getPublicCollectionLinks(collectionId) {
    return await this.request(`/social/collections/${collectionId}/links`);
  }

  async rateCollection(collectionId, score, review = '') {
    return await this.request(`/social/collections/${collectionId}/rate`, {
      method: 'POST',
      body: JSON.stringify({ score, review }),
    });
  }

  async getCollectionRatings(collectionId) {
    return await this.request(`/social/collections/${collectionId}/ratings`);
  }

  async getFriendsFeed(limit = 30) {
    return await this.request(`/social/feed?limit=${limit}`);
  }

  _buildLinkFilterParams(params = {}, includePaging = false) {
    const query = new URLSearchParams();
    if (params.collectionId !== undefined && params.collectionId !== null) query.append('collectionId', params.collectionId);
    if (params.view) query.append('view', params.view);
    if (params.tag) query.append('tag', params.tag);
    if (params.search) query.append('search', params.search);
    if (params.sort) query.append('sort', params.sort);
    if (includePaging) {
      if (params.page !== undefined && params.page !== null) query.append('page', params.page);
      if (params.pageSize !== undefined && params.pageSize !== null) query.append('pageSize', params.pageSize);
    }
    return query.toString();
  }

  // Links Endpoints
  async getLinks(params = {}) {
    const queryString = this._buildLinkFilterParams(params, false);
    const endpoint = queryString ? `/links?${queryString}` : '/links';
    return await this.request(endpoint);
  }

  async getPagedLinks(params = {}) {
    const queryString = this._buildLinkFilterParams(params, true);
    const endpoint = queryString ? `/links/paged?${queryString}` : '/links/paged';
    return await this.request(endpoint);
  }

  async getLinkById(id) {
    return await this.request(`/links/${id}`);
  }

  async createLink(linkData) {
    return await this.request('/links', {
      method: 'POST',
      body: JSON.stringify(linkData),
    });
  }

  async updateLink(id, linkData) {
    return await this.request(`/links/${id}`, {
      method: 'PUT',
      body: JSON.stringify(linkData),
    });
  }

  async deleteLink(id, permanent = false) {
    const query = permanent ? '?permanent=true' : '';
    return await this.request(`/links/${id}${query}`, {
      method: 'DELETE',
    });
  }

  async getTrashLinks() {
    return await this.request('/links/trash');
  }

  async restoreLink(id) {
    return await this.request(`/links/${id}/restore`, {
      method: 'POST',
    });
  }

  async permanentDeleteLink(id) {
    return await this.request(`/links/${id}/permanent`, {
      method: 'DELETE',
    });
  }

  async emptyTrash() {
    return await this.request('/links/trash', {
      method: 'DELETE',
    });
  }

  async toggleFavorite(id) {
    return await this.request(`/links/${id}/favorite`, { method: 'PATCH' });
  }

  async toggleReadLater(id) {
    return await this.request(`/links/${id}/read-later`, { method: 'PATCH' });
  }

  async toggleArchive(id) {
    return await this.request(`/links/${id}/archive`, { method: 'PATCH' });
  }

  async toggleWatched(id) {
    return await this.request(`/links/${id}/watched`, { method: 'PATCH' });
  }

  async rateLink(id, rating) {
    return await this.request(`/links/${id}/rate`, {
      method: 'PATCH',
      body: JSON.stringify({ rating }),
    });
  }

  async seedData(seedData) {
    return await this.request('/links/seed', {
      method: 'POST',
      body: JSON.stringify(seedData),
    });
  }

  // Extended Features Endpoints
  async scrapeMetadata(url) {
    return await this.request(`/links/scrape?url=${encodeURIComponent(url)}`);
  }

  async checkDuplicate(url) {
    return await this.request(`/links/check-duplicate?url=${encodeURIComponent(url)}`);
  }

  async checkLinkStatus(url, linkId = 0) {
    return await this.request('/links/check-status', {
      method: 'POST',
      body: JSON.stringify({ url, linkId }),
    });
  }

  async summarizeLink(id, refresh = false) {
    const query = refresh ? '?refresh=true' : '';
    return await this.request(`/links/${id}/summarize${query}`, {
      method: 'POST',
    });
  }

  async runHealthScan(collectionId = null, maxLinks = 25) {
    return await this.request('/links/health-scan', {
      method: 'POST',
      body: JSON.stringify({ collectionId, maxLinks }),
    });
  }

  async checkUrlSafety(url) {
    return await this.request(`/links/safety-check?url=${encodeURIComponent(url)}`);
  }

  async semanticSearch(q, limit = 24) {
    return await this.request(`/links/semantic-search?q=${encodeURIComponent(q)}&limit=${limit}`);
  }

  async executeBulkAction(data) {
    return await this.request('/links/bulk', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async batchImportLinks(links) {
    return await this.request('/links/batch-import', {
      method: 'POST',
      body: JSON.stringify(links),
    });
  }

  async getPublicCollection(shareSlug) {
    return await this.request(`/collections/public/${encodeURIComponent(shareSlug)}`);
  }

  // Tags Management Endpoints
  async getTags() {
    return await this.request('/tags');
  }

  async renameOrMergeTag(sourceTag, targetTag) {
    return await this.request('/tags/rename', {
      method: 'PUT',
      body: JSON.stringify({ sourceTag, targetTag }),
    });
  }

  async deleteTag(tagName) {
    return await this.request(`/tags?name=${encodeURIComponent(tagName)}`, {
      method: 'DELETE',
    });
  }

  // Direct Messaging & Real-Time Chat Endpoints
  getSignalRHubUrl() {
    if (API_BASE.startsWith('http://') || API_BASE.startsWith('https://')) {
      return `${API_BASE.replace(/\/api\/?$/, '')}/hubs/chat`;
    }
    return '/hubs/chat';
  }

  async getChatConversations() {
    return await this.request('/chat/conversations');
  }

  async getChatUnreadCount() {
    return await this.request('/chat/unread-count');
  }

  async getChatMessages(friendId, take = 50, beforeId = null) {
    const params = new URLSearchParams({ take: String(take) });
    if (beforeId) params.set('beforeId', String(beforeId));
    return await this.request(`/chat/messages/${friendId}?${params.toString()}`);
  }

  async sendChatMessage(payload) {
    return await this.request('/chat/messages', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async markChatRead(friendId) {
    return await this.request(`/chat/messages/${friendId}/read`, {
      method: 'POST',
    });
  }
}

export const api = new ApiClient();
export default api;
