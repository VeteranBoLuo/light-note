import { randomUUID } from 'node:crypto';
import { parseCommunityPostDocument } from '@lightnote/shared/community-feed';
import { notificationPresentation } from '@lightnote/shared/notification-presentation';
import pool from '../../db/index.js';
import { extractBlocks } from '../knowledgeText.js';
import { publishCommunityDirectChange } from '../communityChat/realtimeBroker.js';
import { createNotification } from '../notification.js';
import { queueNotificationChange } from '../notificationRealtimeEvents.js';
import { buildProfilePayload, loadCommunityProfileAuthor } from '../services/communityChatProfileService.js';
import {
  access,
  ensureProfile,
  expectedRevision,
  fail,
  first,
  identity,
  pairAllowed,
  parseJson,
  publicId,
  requirePair,
  strictFields,
  transaction,
} from './core.js';
import { listPosts, postDetail, pageOptions } from './posts.js';
export async function profileOptions({ user, env = process.env, db = pool }) {
  await access(db, user, { env, ownSafety: true });
  const row = await first(db, 'SELECT * FROM community_profile_options WHERE user_id=?', [user.id]);
  return {
    userPublicId: (await identity(db, user.id)).userPublicId,
    enabled: true,
    revision: Number(row?.row_revision || 0),
    interests: parseJson(row?.interests) || [],
    featuredPosts: parseJson(row?.featured_posts) || [],
    commentNotificationsEnabled: row ? Boolean(row.comment_notifications_enabled) : true,
    likeNotificationsEnabled: row ? Boolean(row.like_notifications_enabled) : true,
    mentionNotificationsEnabled: row ? Boolean(row.mention_notifications_enabled) : true,
  };
}
export async function updateProfileOptions({ user, input, env = process.env, db = pool }) {
  strictFields(input, [
    'requestId',
    'expectedRevision',
    'enabled',
    'consentVersion',
    'interests',
    'featuredPosts',
    'commentNotificationsEnabled',
    'mentionNotificationsEnabled',
    'likeNotificationsEnabled',
  ]);
  for (const field of [
    'enabled',
    'commentNotificationsEnabled',
    'mentionNotificationsEnabled',
    'likeNotificationsEnabled',
  ])
    if (input[field] !== undefined && typeof input[field] !== 'boolean') fail('COMMUNITY_INVALID_INPUT');
  return transaction(
    { user, requestId: input.requestId, action: 'updateProfileOptions', input, env, db, ownSafety: true },
    async (c) => {
      const previous = await first(c, 'SELECT * FROM community_profile_options WHERE user_id=? FOR UPDATE', [user.id]);
      expectedRevision(input.expectedRevision, previous?.row_revision || 0);
      const row = await ensureProfile(c, user.id);
      if (
        (input.interests && JSON.stringify(input.interests) !== JSON.stringify(parseJson(row.interests))) ||
        (input.featuredPosts && JSON.stringify(input.featuredPosts) !== JSON.stringify(parseJson(row.featured_posts)))
      )
        await access(c, user, { env, write: true, lock: true });
      const interests = input.interests ?? parseJson(row.interests),
        featured = input.featuredPosts ?? parseJson(row.featured_posts);
      if (
        !Array.isArray(interests) ||
        interests.length > 3 ||
        interests.some((s) => typeof s !== 'string' || !/^[a-z0-9-]{1,40}$/.test(s)) ||
        !Array.isArray(featured) ||
        featured.length > 3
      )
        fail('COMMUNITY_INVALID_INPUT');
      if (interests.length) {
        const [topics] = await c.query(
          `SELECT slug FROM community_topics WHERE enabled=1 AND slug IN (${interests.map(() => '?').join(',')})`,
          interests,
        );
        if (topics.length !== new Set(interests).size) fail('COMMUNITY_TOPIC_UNAVAILABLE', 409);
      }
      for (const id of featured) {
        publicId(id);
        if (
          !(await first(c, "SELECT id FROM community_posts WHERE public_id=? AND author_id=? AND status='published'", [
            id,
            user.id,
          ]))
        )
          fail('COMMUNITY_CONTENT_UNAVAILABLE', 404);
      }
      await identity(c, user.id);
      const revision = Number(previous?.row_revision || 0) + 1;
      await c.query(
        'UPDATE community_profile_options SET enabled=?,consent_version=?,interests=?,featured_posts=?,comment_notifications_enabled=?,mention_notifications_enabled=?,like_notifications_enabled=?,row_revision=? WHERE user_id=?',
        [
          1,
          row.consent_version,
          JSON.stringify([...new Set(interests)]),
          JSON.stringify([...new Set(featured)]),
          input.commentNotificationsEnabled ?? row.comment_notifications_enabled,
          input.mentionNotificationsEnabled ?? row.mention_notifications_enabled,
          input.likeNotificationsEnabled ?? row.like_notifications_enabled,
          revision,
          user.id,
        ],
      );
      return { revision, enabled: true };
    },
  );
}
export async function publicProfileRow(db, id, viewer, lock = false, byCommunityId = false) {
  const row = await first(
    db,
    `SELECT u.id,u.role,COALESCE(NULLIF(u.alias,''),'成员') AS name,i.public_id,i.community_id,o.interests,o.featured_posts FROM community_chat_user_identities i JOIN user u ON u.id=i.user_id LEFT JOIN community_profile_options o ON o.user_id=i.user_id WHERE ${byCommunityId ? 'i.community_id' : 'i.public_id'}=? AND u.del_flag='0' AND u.role<>'visitor' AND NOT EXISTS(SELECT 1 FROM community_chat_members m WHERE m.user_id=u.id AND m.status='banned')${lock ? ' FOR UPDATE' : ''}`,
    [byCommunityId ? id : publicId(id)],
  );
  if (!row || !(await pairAllowed(db, viewer, row.id, { lock }))) fail('COMMUNITY_CONTENT_UNAVAILABLE', 404);
  return row;
}
export async function relation({ user, input, env = process.env, db = pool }) {
  strictFields(input, ['requestId', 'userPublicId', 'action', 'enabled']);
  if (!['follow', 'mute', 'block'].includes(input.action) || typeof input.enabled !== 'boolean')
    fail('COMMUNITY_INVALID_INPUT');
  let changedPeer;
  const result = await transaction(
    {
      user,
      requestId: input.requestId,
      action: 'relation',
      input,
      env,
      db,
      ownSafety: input.action !== 'follow' || !input.enabled,
    },
    async (c) => {
      const target = await first(
        c,
        "SELECT i.user_id,u.role,u.preferences FROM community_chat_user_identities i JOIN user u ON u.id=i.user_id WHERE i.public_id=? AND u.del_flag='0' FOR UPDATE",
        [publicId(input.userPublicId)],
      );
      if (!target || target.user_id === user.id) fail('COMMUNITY_INTERACTION_UNAVAILABLE', 404);
      if (input.action === 'block') {
        if (target.role === 'root') fail('COMMUNITY_OFFICIAL_BLOCK_FORBIDDEN', 403);
        if (input.enabled) {
          await c.query('INSERT IGNORE INTO community_chat_blocks (id,user_id,blocked_user_id) VALUES (?,?,?)', [
            randomUUID(),
            user.id,
            target.user_id,
          ]);
          await clearBlockedRelations(c, user.id, target.user_id);
        } else
          await c.query('DELETE FROM community_chat_blocks WHERE user_id=? AND blocked_user_id=?', [
            user.id,
            target.user_id,
          ]);
      } else if (input.action === 'follow') {
        if (input.enabled) {
          const actor = await identity(c, user.id);
          await publicProfileRow(c, input.userPublicId, user.id, true);
          await requirePair(c, user.id, target.user_id, { lock: true });
          const [follow] = await c.query(
            'INSERT IGNORE INTO community_follows (follower_user_id,followee_user_id) VALUES (?,?)',
            [user.id, target.user_id],
          );
          if (follow.affectedRows && parseJson(target.preferences)?.notificationsInApp !== false) {
            const { alias } = await first(c, 'SELECT alias FROM user WHERE id=?', [user.id]);
            const meta = { kind: 'follow', actorId: actor.userPublicId, actorName: alias?.trim() || '' };
            const type = 'community_feed';
            // The per-recipient source key survives unfollowing and deleting the notice.
            await createNotification(
              target.user_id,
              {
                type,
                title: notificationPresentation({ type, meta }).title,
                meta,
                sourceType: 'community_feed_follow',
                sourceId: actor.userPublicId,
                inAppOnly: true,
              },
              c,
            );
          }
        } else
          await c.query('DELETE FROM community_follows WHERE follower_user_id=? AND followee_user_id=?', [
            user.id,
            target.user_id,
          ]);
      } else {
        if (input.enabled)
          await c.query('INSERT IGNORE INTO community_user_mutes (user_id,target_user_id) VALUES (?,?)', [
            user.id,
            target.user_id,
          ]);
        else
          await c.query('DELETE FROM community_user_mutes WHERE user_id=? AND target_user_id=?', [
            user.id,
            target.user_id,
          ]);
      }
      if (input.action === 'block') {
        queueNotificationChange(c, [user.id, target.user_id]);
        changedPeer = target.user_id;
      }
      return { userPublicId: input.userPublicId, action: input.action, enabled: input.enabled };
    },
  );
  if (changedPeer) publishCommunityDirectChange(user.id, changedPeer);
  return result;
}
export async function clearBlockedRelations(c, a, b) {
  queueNotificationChange(c, [a, b]);
  // Called from the old chat block transaction too; missing P2 tables must not break chat.
  try {
    await c.query(
      'DELETE FROM community_follows WHERE (follower_user_id=? AND followee_user_id=?) OR (follower_user_id=? AND followee_user_id=?)',
      [a, b, b, a],
    );
  } catch (e) {
    if (e.code !== 'ER_NO_SUCH_TABLE') throw e;
  }
}
export async function publicProfile({ user, id, input = {}, env = process.env, db = pool }) {
  await access(db, user, { env });
  const card = input.view === 'card';
  const summary = input.summary === 'true';
  const byCommunityId = card && typeof id === 'string' && /^ln_[2-9A-HJ-NP-Z]{6,8}$/.test(id);
  const row = await publicProfileRow(db, id, user?.id || '', false, byCommunityId);
  const target = row.public_id;
  const readFeatured = () => loadFeaturedPosts({ user, target, stored: row.featured_posts, env, db });
  const readPreviewPosts = async () => {
    const limit = 2;
    const featured = (await readFeatured()).slice(0, limit);
    if (featured.length === limit) return featured.map(cardPost);

    const { items } = await listPosts({ user, input: { author: target, limit }, env, db });
    const featuredIds = new Set(featured.map((post) => post.publicId));
    return [...featured, ...items.filter((post) => !featuredIds.has(post.publicId))]
      .slice(0, limit)
      .map(cardPost);
  };
  if (input.view === 'preview-posts') return { previewPosts: await readPreviewPosts() };

  const { profile, unlocked } = await buildProfilePayload({
    db,
    author: await loadCommunityProfileAuthor({ userId: row.id, db }),
    avatarPath: `/api/community/profiles/${target}/avatar`,
    locale: input.locale === 'en-US' ? 'en-US' : 'zh-CN',
    includeLeaderboardHonors: card || !summary,
    env,
  });
  const followed = user?.id
    ? await first(db, 'SELECT 1 AS yes FROM community_follows WHERE follower_user_id=? AND followee_user_id=?', [
        user.id,
        row.id,
      ])
    : null;
  const allAchievements = unlocked.map(({ key, group }) => ({ key, group }));
  if (card) {
    return {
      ...profile,
      allAchievements,
      previewPosts: await readPreviewPosts(),
      following: Boolean(followed),
      isOwn: row.id === user?.id,
    };
  }
  const muted = user?.id
    ? await first(db, 'SELECT 1 AS yes FROM community_user_mutes WHERE user_id=? AND target_user_id=?', [
        user.id,
        row.id,
      ])
    : null;
  const page = summary ? { items: [], nextCursor: null } : await listPosts({ user, input: { author: target }, env, db });
  return {
    ...profile,
    followerCount: await relationCount(db, row.id, user?.id || '', true),
    followingCount: await relationCount(db, row.id, user?.id || '', false),
    allAchievements,
    featuredPostItems: summary ? [] : await readFeatured(),
    userPublicId: target,
    communityId: row.community_id,
    interests: parseJson(row.interests) || [],
    featuredPosts: parseJson(row.featured_posts) || [],
    following: Boolean(followed),
    muted: Boolean(muted),
    isOwn: row.id === user?.id,
    posts: page,
  };
}

async function loadFeaturedPosts({ user, target, stored, env, db }) {
  return (
    await Promise.all(
      (parseJson(stored) || []).map(async (id) => {
        try {
          const post = await postDetail({ user, id, env, db });
          return post.author.userPublicId === target ? post : null;
        } catch (error) {
          if (error.status === 404) return null;
          throw error;
        }
      }),
    )
  ).filter(Boolean);
}

function cardPost({ publicId, title, body }) {
  const text = parseCommunityPostDocument(body).blocks
    .filter((block) => block.kind === 'text')
    .map((block) => block.source)
    .join('\n');
  const snippet = [...extractBlocks(text).map((block) => block.text).join(' ')];
  return {
    publicId,
    title,
    excerpt: snippet.length > 140 ? `${snippet.slice(0, 140).join('')}…` : snippet.join(''),
  };
}

// Keep the counts and cursor pages subject to the same account and block filters.
function relationSource(followers) {
  const member = followers ? 'follower_user_id' : 'followee_user_id';
  const owner = followers ? 'followee_user_id' : 'follower_user_id';
  return `FROM community_follows f
    JOIN user u ON u.id=f.${member} AND u.del_flag='0' AND u.role<>'visitor'
    JOIN community_chat_user_identities i ON i.user_id=u.id
    WHERE f.${owner}=?
      AND NOT EXISTS(SELECT 1 FROM community_chat_members m WHERE m.user_id=u.id AND m.status='banned')
      AND NOT EXISTS(SELECT 1 FROM community_chat_blocks b
        WHERE (b.user_id=? AND b.blocked_user_id=u.id) OR (b.blocked_user_id=? AND b.user_id=u.id))`;
}

async function relationCount(db, targetId, viewer, followers) {
  const row = await first(db, `SELECT COUNT(*) AS count ${relationSource(followers)}`, [targetId, viewer, viewer]);
  return Number(row.count);
}

export async function relationList({ user, input, env = process.env, db = pool }) {
  const account = await access(db, user, { env });
  const viewer = user?.id || '';
  const own = input.scope === 'me';
  if (own && !account) fail('COMMUNITY_LOGIN_REQUIRED', 403);
  if (own && input.userPublicId !== undefined) fail('COMMUNITY_INVALID_INPUT');
  // Opening the account menu must not create a public identity or hydrate posts and achievements.
  if (own && input.kind === 'summary') {
    const [followingCount, followerCount] = await Promise.all([
      relationCount(db, account.id, viewer, false),
      relationCount(db, account.id, viewer, true),
    ]);
    return { followingCount, followerCount };
  }
  const followers = input.kind === 'followers';
  if (!followers && input.kind !== 'following') fail('COMMUNITY_INVALID_INPUT');
  const target = own ? account : await publicProfileRow(db, input.userPublicId, viewer);
  const { limit } = pageOptions(input);
  if (input.after) publicId(input.after);
  const [rows] = await db.query(
    `SELECT i.public_id AS userPublicId,i.community_id AS communityId,1 AS profileEnabled,
      COALESCE(NULLIF(u.alias,''),'成员') AS name, (u.head_picture IS NOT NULL AND u.head_picture<>'') AS hasAvatar
      ${relationSource(followers)} ${input.after ? 'AND i.public_id>?' : ''} ORDER BY i.public_id LIMIT ?`,
    [target.id, viewer, viewer, ...(input.after ? [input.after] : []), limit + 1],
  );
  const items = rows.slice(0, limit).map(({ hasAvatar, ...member }) => ({
    ...member,
    avatar: hasAvatar ? `/api/community/profiles/${member.userPublicId}/avatar` : '',
  }));
  return { items, nextCursor: rows.length > limit ? rows[limit - 1].userPublicId : null };
}
export async function members({ user, input = {}, env = process.env, db = pool }) {
  await access(db, user, { env });
  const q = String(input.q || '').trim();
  if (!q || Array.from(q).length > 40) return { items: [] };
  const viewer = user?.id || '';
  const pattern = '%' + q.replace(/[=%_]/g, (c) => '=' + c) + '%';
  const [items] = await db.query(
    `SELECT i.public_id AS userPublicId,i.community_id AS communityId,COALESCE(NULLIF(u.alias,''),'成员') AS name FROM community_chat_user_identities i JOIN user u ON u.id=i.user_id AND u.del_flag='0' AND u.role<>'visitor' LEFT JOIN community_profile_options o ON o.user_id=u.id WHERE (CONVERT(u.alias USING utf8mb4) COLLATE utf8mb4_unicode_ci LIKE ? ESCAPE '=' OR CONVERT(i.community_id USING utf8mb4) COLLATE utf8mb4_unicode_ci LIKE ? ESCAPE '=') AND NOT EXISTS(SELECT 1 FROM community_chat_members m WHERE m.user_id=u.id AND m.status='banned') AND NOT EXISTS(SELECT 1 FROM community_chat_blocks b WHERE (b.user_id=? AND b.blocked_user_id=u.id) OR (b.blocked_user_id=? AND b.user_id=u.id)) ORDER BY i.public_id LIMIT 20`,
    [pattern, pattern, viewer, viewer],
  );
  return { items };
}
