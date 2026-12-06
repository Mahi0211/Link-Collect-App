export const INITIAL_FILTERS = {
  mediaTypes: [],
  collectionIds: [],
  rating: null,
  dateAdded: 'all',
  unwatchedOnly: false,
  favoritedOnly: false,
};

export const countActiveFilters = (filters, isAllView = false) => {
  if (!filters) return 0;
  let count = 0;
  if (filters.mediaTypes && filters.mediaTypes.length > 0) count += filters.mediaTypes.length;
  if (isAllView && filters.collectionIds && filters.collectionIds.length > 0) count += filters.collectionIds.length;
  if (filters.rating !== null && filters.rating !== undefined) count += 1;
  if (filters.dateAdded && filters.dateAdded !== 'all') count += 1;
  if (filters.unwatchedOnly) count += 1;
  if (filters.favoritedOnly) count += 1;
  return count;
};
