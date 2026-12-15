function parse(value) {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...parsed } : {};
  } catch {
    return {};
  }
}

export function readCloudSpacePreference(value, key = 'cloudIncludeDescendants') {
  return { includeDescendants: parse(value)[key] === true };
}

export function mergeCloudSpacePreference(value, includeDescendants, key = 'cloudIncludeDescendants') {
  return JSON.stringify({ ...parse(value), [key]: includeDescendants });
}

// Full-object saves from older clients must never overwrite this independently saved preference.
export function preserveCloudSpacePreference(incoming, persisted) {
  const next = parse(incoming);
  const saved = parse(persisted);
  for (const key of ['cloudIncludeDescendants', 'bookmarkIncludeDescendants', 'tagIncludeDescendants']) {
    if (Object.hasOwn(saved, key)) next[key] = saved[key];
    else delete next[key];
  }
  delete next.cloud_include_descendants;
  delete next.bookmark_include_descendants;
  delete next.tag_include_descendants;
  return JSON.stringify(next);
}
