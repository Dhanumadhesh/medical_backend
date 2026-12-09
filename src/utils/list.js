// Search, sort and pagination shared by every list endpoint.
// With MongoDB these become query, sort, skip and limit inside the repositories.
export function search(items, term, fields) {
  if (!term) return items;
  const needle = term.toLowerCase();
  return items.filter((item) => fields.some((f) => String(item[f] ?? '').toLowerCase().includes(needle)));
}

export function paginate(items, { page = 1, limit = 20, sortBy, order = 'asc' } = {}) {
  const sorted = [...items];
  if (sortBy) {
    const direction = order === 'desc' ? -1 : 1;
    sorted.sort((a, b) => {
      const x = a[sortBy] ?? '';
      const y = b[sortBy] ?? '';
      const result = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return result * direction;
    });
  }
  return {
    items: sorted.slice((page - 1) * limit, page * limit),
    pagination: { page, limit, total: sorted.length, totalPages: Math.ceil(sorted.length / limit) },
  };
}
