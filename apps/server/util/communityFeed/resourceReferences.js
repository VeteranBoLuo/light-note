import { flags } from '../publicResources/core.js';
import { livePublicationSql, readJoins, visibleSql } from '../publicResources/read.js';
import { publicResourceSchemaReady } from '../publicResources/schema.js';
import { fail } from './core.js';

// Resolve by the owner's canonical source key, never by a publication ID supplied by the client.
export async function publicationChoices(db, owner, kind, ids, env) {
  const enabled = flags(env).enabled;
  if (!(await publicResourceSchemaReady(db))) {
    if (enabled) fail('COMMUNITY_RESOURCES_UNAVAILABLE', 503);
    return new Map();
  }
  const [rows] = await db.query(
    `SELECT p.source_id,p.public_id,p.removed,p.withdrawn,p.published_revision_id,r.revision,r.title,
       (${livePublicationSql()}) AS live
     FROM public_resource_publications p LEFT JOIN public_resource_revisions r ON r.id=p.published_revision_id
     WHERE p.owner_id=? AND p.kind=? AND p.source_id IN (${ids.map(() => '?').join(',')})`,
    [owner, kind, ...ids],
  );
  const choices = new Map();
  for (const row of rows) {
    // A takedown or unavailable live reference must not silently turn into a copy of a private draft.
    if (row.removed || (!row.withdrawn && row.published_revision_id))
      choices.set(row.source_id, enabled && row.live ? row : null);
  }
  return choices;
}

// Resolve the current approved version in one batch. Never fall back to the source or a stale title.
export async function resolveReferences(db, rows, user, env, { detail = false, binding = false } = {}) {
  const refs = rows.filter((row) => row.publication_id);
  if (!refs.length) return rows;
  const ids = [...new Set(refs.map((row) => row.publication_id))];
  const visible = new Map();
  if (
    user?.id &&
    ['root', 'user', 'test'].includes(user.role) &&
    flags(env).enabled &&
    (await publicResourceSchemaReady(db))
  ) {
    const [versions] = await db.query(
      `SELECT p.public_id,p.owner_id,p.kind,r.title,r.revision${detail ? ',r.body,r.url,r.description' : ''}
       ${readJoins} WHERE p.public_id IN (${ids.map(() => '?').join(',')}) AND ${visibleSql()}${binding ? ' FOR UPDATE' : ''}`,
      [...ids, user.id, user.id],
    );
    for (const version of versions) visible.set(version.public_id, version);
  }
  for (const row of refs) {
    const version = visible.get(row.publication_id);
    // Before the first bind, approval changes invalidate the preview. Published links follow approved updates.
    if (
      !version ||
      version.owner_id !== row.owner_id ||
      version.kind !== row.kind ||
      (!row.post_id && version.revision !== row.publication_revision)
    ) {
      if (binding || detail) fail('COMMUNITY_RESOURCE_UNAVAILABLE', binding ? 409 : 404);
      row.unavailable = true;
      row.title = '';
      continue;
    }
    row.title = version.title;
    if (detail) {
      row.body = version.body;
      row.url = version.url;
      row.description = version.description;
    }
  }
  return rows;
}
