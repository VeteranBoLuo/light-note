import { migratePublicResourceSchema } from '../publicResources/schema.js';
import { readHtmlPost } from './htmlPosts.js';
import { ensureMembershipSchema } from '../lifetimeMembership.js';
import { consumePostReview } from './reviewWorker.js';
import { communityGrowthMetrics, communityWeekPosts } from './growthMetrics.js';
import { taskRewardStates, claimTaskRewards } from './taskRewards.js';
import { resolveAchievements } from '../growth.js';
import { POINTS_EARNING_C5_POLICY_VERSION, POINTS_EARNING_C8_POLICY_VERSION } from '../pointsEarningPolicy.js';
import { listTopics, topicDetail, saveTopic } from './topics.js';
import { eligibleResources, prepareResource, readResource, discardResource, cleanupResources, resourcesReady } from './resources.js';
import { readImage, uploadImage, discardImage, cleanupImages, imagesReady } from './images.js';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { ensureCommunityFeedSchema, communityFeedSchemaReady } from './schema.js';
import { COMMUNITY_CHAT_TABLE_SQL } from '../communityChatSchema.js';
import { submitPost, moderatePost, setPostPinned, listPosts, postDetail, postLinkTitles, withdrawPost, deletePost, ownPosts } from './posts.js';
import {
  createComment,
  withdrawComment,
  moderateComment,
  listComments,
  ownComments,
  resolveQuestion,
  postState,
  commentState,
} from './comments.js';
import { relation, relationList, updateProfileOptions, profileOptions, members, publicProfile } from './profiles.js';
import { reportContent, appeal, results, dismissReport, moderationQueue } from './governance.js';
import { markNotificationSnapshotRead } from '../notificationReadSnapshot.js';
import { purgeCommunityFeedData } from './lifecycle.js';
import { COMMUNITY_FEED_TABLES } from './schema.js';
import { identity } from './core.js';
import { leaderboardRange } from '../leaderboardPolicy.js';
import { localSqlStatements } from '../localSqlStatements.js';
import {
  consumeCommunityEvent,
  feedNotificationVisibleSql,
  feedNotificationContentSql,
  feedNotificationPostReviewSql,
  withFeedNotificationPostReview,
} from './notifications.js';
const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const env = {
  COMMUNITY_FEED_ENABLED: 'true',
  COMMUNITY_FEED_WRITES_ENABLED: 'true',
  COMMUNITY_CHAT_ACCESS_MODE: 'public',
  COMMUNITY_FEED_WORKER_ENABLED: 'true',
};
const A = { id: 'a', role: 'user' },
  B = { id: 'b', role: 'user' },
  ROOT = { id: 'root', role: 'root' };
let db, admin;
const schema = 'community_feed_' + randomUUID().replaceAll('-', '');
const input = (values = {}) => ({ requestId: randomUUID(), ...values });
const postInput = (values = {}) =>
  input({
    kind: 'question',
    title: '怎样整理资料？',
    body: '希望交流可行的办法。',
    topics: ['help'],
    profileConsentVersion: 1,
    ...values,
  });
const run = (fn, user, body) => fn({ user, input: body, env, db });
async function reviewNotifications(user) {
  const [rows] = await db.query(
    `SELECT id, type, title, content, link, meta, ${feedNotificationPostReviewSql(true, env)} AS post_review
     FROM notification WHERE user_id=? AND source_type='community_feed_result' AND ${feedNotificationVisibleSql(true)}`,
    [user.id],
  );
  return rows.map(withFeedNotificationPostReview);
}
async function automaticApprovalNotices() {
  const [rows] = await db.query(
    `SELECT id, user_id, title, ${feedNotificationContentSql(true)} AS content, link, meta,
       browser_push_pending, browser_push_created_at
     FROM notification WHERE source_type='community_feed_auto_approved' AND ${feedNotificationVisibleSql(true)}`,
  );
  return rows;
}
async function published(user = A) {
  const p = await run(submitPost, user, postInput());
  if (user.role !== 'root')
    await run(
      moderatePost,
      ROOT,
      input({ postId: p.publicId, expectedRevision: p.revision, action: 'approve', reason: '符合讨论规则' }),
    );
  return postDetail({ user, id: p.publicId, env, db });
}
describe.skipIf(!socketPath)('P2 real database boundaries', () => {
  it('resolves only visible published titles and ignores pending revisions', async () => {
    const post = await published(A);
    const pending = await run(submitPost, A, postInput({ title: '待审核帖子' }));
    const edit = await run(submitPost, A, postInput({
      postId: post.publicId, expectedRevision: post.revision, title: '尚未公开的新标题',
    }));
    const read = (user, ...ids) => run(postLinkTitles, user, { ids: ids.join(',') });
    expect(await read(B, post.publicId, post.publicId.toUpperCase(), pending.publicId, randomUUID())).toEqual({
      items: [{ publicId: post.publicId, title: post.title }],
    });
    expect(await read(ROOT, pending.publicId)).toEqual({ items: [] });
    await db.query('INSERT INTO community_chat_blocks (id,user_id,blocked_user_id) VALUES (?,?,?)', [randomUUID(), A.id, B.id]);
    expect(await read(B, post.publicId)).toEqual({ items: [] });
    await db.query('DELETE FROM community_chat_blocks WHERE user_id=? AND blocked_user_id=?', [A.id, B.id]);
    await run(moderatePost, ROOT, input({ postId: post.publicId, expectedRevision: edit.revision, action: 'approve', reason: '可以公开' }));
    expect(await read(B, post.publicId)).toEqual({ items: [{ publicId: post.publicId, title: '尚未公开的新标题' }] });
    const current = await postDetail({ user: A, id: post.publicId, env, db });
    await run(withdrawPost, A, input({ postId: post.publicId, expectedRevision: current.revision }));
    expect(await read(B, post.publicId)).toEqual({ items: [] });
    await expect(read(B, 'not-a-post-id')).rejects.toMatchObject({ code: 'COMMUNITY_INVALID_INPUT' });
    await expect(read(B, ...Array(31).fill(post.publicId))).rejects.toMatchObject({ code: 'COMMUNITY_INVALID_INPUT' });
  });
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('Temporary socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    await admin.query(`CREATE DATABASE ${schema}`);
    db = mysql.createPool({ socketPath, user: 'root', database: schema, connectionLimit: 8 });
    await db.query(
      "CREATE TABLE user (id varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci PRIMARY KEY, role varchar(255),del_flag varchar(255) DEFAULT '0', alias varchar(80),preferences JSON,head_picture TEXT,create_time DATETIME DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
    );
    await db.query(
      'CREATE TABLE user_growth(user_id varchar(255) PRIMARY KEY,exp int,level int DEFAULT 1,equipped_title varchar(80),equipped_frame varchar(80),equipped_background varchar(64))',
    );
    await db.query(
      'CREATE TABLE user_achievements (user_id varchar(255),achievement_key varchar(80),unlocked_at datetime,claimed_at datetime,reward_points_snapshot int,reward_frame_id_snapshot varchar(80),policy_version varchar(80),PRIMARY KEY(user_id,achievement_key))',
    );
    await db.query(
      'CREATE TABLE points_log (id bigint PRIMARY KEY,user_id varchar(255),reason varchar(80),ref varchar(80))',
    );
    for (const sql of COMMUNITY_CHAT_TABLE_SQL) await db.query(sql);
    await db.query(
      'CREATE TABLE IF NOT EXISTS note(id varchar(255) PRIMARY KEY,create_by varchar(255),del_flag tinyint DEFAULT 0,title varchar(255),content MEDIUMTEXT,type varchar(20)) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    );
    await db.query(
      'CREATE TABLE IF NOT EXISTS bookmark(id varchar(255) PRIMARY KEY,user_id varchar(255),del_flag tinyint DEFAULT 0,name varchar(255),url TEXT) DEFAULT CHARSET=utf8 COLLATE=utf8_general_ci',
    );
    await db.query(`CREATE TABLE user_growth_preferences(user_id varchar(255) PRIMARY KEY,
      weekly_active_target int,streak_reminder_enabled int,celebration_enabled int,low_pressure_mode int,
      timezone varchar(64),utc_offset_minutes int,reward_previous_timezone varchar(64),reward_timezone_switch_at_ms bigint,
      points_goal_item_id varchar(80),points_goal_enabled int)`);
    await db.query(
      'CREATE TABLE points_earning_period_policy(period_type varchar(8),period_key varchar(8),policy_version varchar(80),PRIMARY KEY(period_type,period_key))',
    );
    await db.query(
      'CREATE TABLE IF NOT EXISTS ai_executions(id char(36) PRIMARY KEY,request_id char(36),skill_id varchar(80),status varchar(32),provider_tokens int,provider_call_count int)',
    );
    await db.query(
      'CREATE TABLE IF NOT EXISTS ai_provider_spans(id char(36) PRIMARY KEY,execution_id char(36),usage_status varchar(16))',
    );
    await db.query(
      'CREATE TABLE IF NOT EXISTS security_account_restrictions(id int PRIMARY KEY,user_id varchar(255),restriction_type varchar(32),scope_json json,reason varchar(255),status varchar(20),expires_at datetime,created_at datetime)',
    );
    await migratePublicResourceSchema(db);
    await ensureMembershipSchema(db);
    await ensureCommunityFeedSchema(db);
    await ensureCommunityFeedSchema(db);
    await db.query(
      'CREATE TABLE notification (id char(36) PRIMARY KEY,user_id varchar(255),type varchar(32),title varchar(255),content text,link varchar(255),meta json,batch_id char(36),source_type varchar(40),source_id varchar(160),is_read tinyint,read_time datetime,del_flag tinyint DEFAULT 0,browser_push_pending tinyint,create_time datetime(6) DEFAULT CURRENT_TIMESTAMP(6),browser_push_created_at datetime(6),UNIQUE KEY uk_source(user_id,source_type,source_id))',
    );
  });
  afterAll(async () => {
    await db?.end();
    if (admin) {
      await admin.query(`DROP DATABASE IF EXISTS ${schema}`);
      await admin.end();
    }
  });
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(async () => {
    const [tables] = await db.query('SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE()');
    for (const row of tables) {
      const name = row.TABLE_NAME || row.table_name;
      if (name !== 'community_topics') await db.query(`DELETE FROM \`${name}\``);
    }
    for (const u of [A, B, ROOT])
      await db.query('INSERT INTO user (id,role,alias,preferences) VALUES (?,?,?,?)', [
        u.id,
        u.role,
        `测试成员${u.id}`,
        '{}',
      ]);
  });
  it('mixes approved resources with pinned posts using a stable cursor and private copy state', async () => {
    const pin = await published(ROOT);
    await run(setPostPinned, ROOT, input({ postId: pin.publicId, pinned: true }));
    const post = await published();
    const stamp = '2026-12-01 12:00:00.000001';
    await db.query('UPDATE community_posts SET published_at=?', [stamp]);
    const options = { db, user: B, env: { ...env, PUBLIC_RESOURCES_ENABLED: 'true' } };
    const read = (query = {}, override = {}) =>
      listPosts({ ...options, input: { discovery: '1', ...query }, ...override });
    async function publish(kind, time) {
      const id = randomUUID();
      if (kind === 'bookmark') {
        await db.query("INSERT INTO bookmark(id,user_id,name,url) VALUES(?,'a','private','https://example.org')", [id]);
      } else await db.query("INSERT INTO note(id,create_by,content) VALUES(?,'a','private')", [id]);
      const [{ insertId }] = await db.query(
        "INSERT INTO public_resource_publications(public_id,owner_id,kind,source_id,published_at) VALUES(?,'a',?,?,?)",
        [id, kind, id, time],
      );
      const [revision] = await db.query(
        "INSERT INTO public_resource_revisions(publication_id,revision,title,body,url,description,fingerprint,status) VALUES(?,1,'Shared','Example',?,'Public',?,'approved')",
        [insertId, kind === 'bookmark' ? 'https://example.org' : '', 'a'.repeat(64)],
      );
      await db.query('UPDATE public_resource_publications SET published_revision_id=? WHERE id=?', [revision.insertId, insertId]);
      return id;
    }
    const link = await publish('bookmark', stamp);
    const note = await publish('note', '2026-12-01 12:00:00.000002');
    const ids = (page) => page.items.map((item) => item.publicId);
    expect(ids(await read())).toEqual([pin.publicId, note, post.publicId, link]);
    expect((await read({ limit: 1 })).latest.publicId).toBe(note);
    const collected = [];
    let before;
    do {
      const result = await read({ limit: 1, before });
      collected.push(...ids(result));
      before = result.nextCursor;
    } while (before && collected.length < 6);
    expect(collected).toEqual([pin.publicId, note, post.publicId, link]);
    expect(ids(await read({ stream: 'resources' }))).toEqual([note, link]);
    expect(ids(await read({ q: 'example.org' }))).toEqual([link]);
    expect(ids(await read({ topic: 'help' }))).toHaveLength(2);
    expect(ids(await read({}, { previewReadOnly: true }))).toHaveLength(2);
    expect(ids(await read({}, { user: null }))).toHaveLength(2);
    expect(ids(await read({}, { env }))).toHaveLength(2);
    expect(ids(await read({ stream: 'following' }))).toEqual([]);
    await db.query("INSERT INTO community_follows(follower_user_id,followee_user_id) VALUES('b','a')");
    expect(ids(await read({ stream: 'following' }))).toEqual([note, post.publicId, link]);
    const posts = await read({ stream: 'posts', limit: 1 });
    expect(ids(posts)).toEqual([pin.publicId]);
    expect(ids(await read({ stream: 'posts', before: posts.nextCursor }))).toEqual([post.publicId]);
    expect(ids(await read({ stream: 'posts', q: 'example.org' }))).toEqual([]);
    await expect(read({ stream: 'explore' })).rejects.toMatchObject({ code: 'COMMUNITY_INVALID_INPUT' });
    await db.query("INSERT INTO bookmark(id,user_id,name,url,del_flag) VALUES('mine','b','private','https://example.org',1)");
    expect((await read({ q: 'example.org' })).items[0]).toMatchObject({
      origin: 'public', title: 'Shared', summary: 'Public', saved: { id: 'mine', inTrash: true },
    });
    await db.query('UPDATE public_resource_publications SET withdrawn=1 WHERE public_id=?', [note]);
    expect(ids(await read({ stream: 'resources' }))).toEqual([link]);
    await db.query("INSERT INTO community_user_mutes(user_id,target_user_id) VALUES ('b','a')");
    expect(ids(await read({ stream: 'resources' }))).toEqual([]);
    await db.query('DELETE FROM community_user_mutes');
    await db.query("INSERT INTO community_chat_blocks(id,user_id,blocked_user_id) VALUES(UUID(),'a','b')");
    expect(ids(await read({ stream: 'resources' }))).toEqual([]);
    await expect(read({ before: 'bad' })).rejects.toMatchObject({ code: 'COMMUNITY_INVALID_INPUT' });
  });
  it('publishes immutable HTML only as Root, with revision-bound access, pinning and idempotent writes', async () => {
    const cover = randomUUID();
    await db.query(
      "INSERT INTO community_post_images (public_id,owner_id,object_key,content_type,content_hash,file_size,width,height,status) VALUES (?,'root','test','image/png','abc',99,900,300,'ready')",
      [cover],
    );
    const source = '<!doctype html><body><h1>指南</h1><script>document.title="OK"</script></body>';
    const metadata = postInput({ kind: 'share', fileName: '指南.html', images: [cover], pinned: true });
    const send = (user, input, document = source) =>
      submitPost({ user, input, env, db, htmlFile: { buffer: Buffer.from(document) } });
    await expect(send(A, metadata)).rejects.toMatchObject({ status: 403 });
    await expect(send({ ...A, role: 'root' }, metadata)).rejects.toMatchObject({ status: 403 });
    await expect(run(submitPost, ROOT, metadata)).rejects.toMatchObject({ code: 'COMMUNITY_INVALID_INPUT' });
    for (const html of ['text', '<body><iframe></iframe>', '<body><script src="/other"></script>'])
      await expect(send(ROOT, metadata, html)).rejects.toMatchObject({ code: 'COMMUNITY_HTML_INVALID' });
    const post = await send(ROOT, metadata);
    expect(await send(ROOT, metadata)).toEqual(post);
    await expect(send(ROOT, metadata, source + 'x')).rejects.toMatchObject({ code: 'COMMUNITY_REQUEST_REUSED' });
    const [card] = (await run(listPosts, B, {})).items;
    expect(card).toMatchObject({ pinned: true, htmlRevision: 1, status: 'published' });
    expect(JSON.stringify(card)).not.toContain('<script>');
    expect(await run(postLinkTitles, B, { ids: post.publicId })).toEqual({
      items: [{ publicId: post.publicId, title: card.title, isHtml: true }],
    });
    expect((await run(ownPosts, ROOT, {})).items[0]).toMatchObject({ htmlRevision: 1, pinned: true });
    const read = (revision, user = B) => readHtmlPost({ user, id: post.publicId, input: { revision }, env, db });
    expect(await read(1)).toEqual({ document: source });
    expect((await read(1, ROOT)).fileName).toBe(metadata.fileName);
    const edit = { postId: post.publicId, expectedRevision: post.revision };
    await expect(run(submitPost, ROOT, postInput(edit))).rejects.toMatchObject({ code: 'COMMUNITY_CLIENT_UPDATE_REQUIRED' });
    // Split a multibyte character at the first boundary and exceed the default 4 MiB packet limit.
    const large = '<body>' + 'a'.repeat(1024 * 1024 - 7) + '轻笺'.repeat(600000) + '</body>';
    const updated = await send(ROOT, { ...metadata, ...edit, requestId: randomUUID(), pinned: false }, large);
    await expect(read(1)).rejects.toMatchObject({ status: 404 });
    const detail = await postDetail({ user: B, id: post.publicId, db, env });
    expect(detail.pinned).toBe(false);
    expect((await read(detail.htmlRevision)).document).toBe(large);
    await run(withdrawPost, ROOT, input({ postId: post.publicId, expectedRevision: updated.revision }));
    await expect(read(detail.htmlRevision)).rejects.toMatchObject({ status: 404 });
    await purgeCommunityFeedData(db, new Set(COMMUNITY_FEED_TABLES), ROOT.id);
    expect((await db.query('SELECT revision_id FROM community_revision_html'))[0]).toHaveLength(0);
  });
  const reviewEnv = { ...env, COMMUNITY_AI_REVIEW_ENABLED: 'true' };
  const reviewSubmit = (values = {}) => submitPost({ user: A, input: postInput(values), env: reviewEnv, db });
  const reviewDependencies = (beforeCommit = async () => {}, decision = 'pass') => ({
    db,
    env: reviewEnv,
    withDispatch: async (_db, userId, callback) => callback({ user: { id: userId, role: 'user' } }),
    runSkill: vi.fn(async (request, _req, dependencies) => {
      expect(dependencies.executionConfigOverrides).toEqual({ billingPolicy: 'system', systemId: 'community_review' });
      await beforeCommit();
      await dependencies.commitValidatedResult({
        response: {
          result: { decision, categories: decision === 'pass' ? [] : ['uncertain'], reason: '测试审核结论' },
        },
      });
      const executionId = randomUUID();
      await db.query('INSERT INTO ai_executions VALUES (?,?,?,?,?,?)', [
        executionId,
        request.requestId,
        'community.review_screen',
        'completed',
        1000,
        1,
      ]);
      await db.query('INSERT INTO ai_provider_spans VALUES (?,?,?)', [randomUUID(), executionId, 'reported']);
    }),
  });
  it('automatically publishes pure text and sends the author result and one Root inbox notice', async () => {
    await db.query("INSERT INTO user (id,role,preferences) VALUES ('quiet-root','root',JSON_OBJECT('notificationsInApp',FALSE))");
    const submitted = await reviewSubmit();
    expect((await db.query("SELECT * FROM community_outbox WHERE kind='review'"))[0]).toHaveLength(0);
    const dependencies = reviewDependencies();
    expect(await consumePostReview(dependencies)).toBe(true);
    expect(await consumePostReview(dependencies)).toBe(false);
    expect(dependencies.runSkill).toHaveBeenCalledTimes(1);
    expect((await postDetail({ user: B, id: submitted.publicId, env, db })).body).toBe(postInput().body);
    expect((await db.query('SELECT status FROM community_post_review_jobs'))[0][0].status).toBe('passed');
    expect((await db.query("SELECT * FROM community_moderation_actions WHERE reason='ai_pass'"))[0]).toHaveLength(1);
    expect((await db.query("SELECT * FROM community_outbox WHERE kind='result'"))[0]).toHaveLength(1);
    while (await consumeCommunityEvent({ db, env })) {}
    const [notice] = await reviewNotifications(A);
    expect(notice).toMatchObject({
      content: null,
      link: `/community/posts/${submitted.publicId}`,
      meta: { kind: 'result', action: 'approve' },
    });
    // Reproduce the old row, including its generic destination and audit reason.
    await db.query("UPDATE notification SET content='ai_pass', link='/community/manage?tab=results' WHERE id=?", [
      notice.id,
    ]);
    expect(await reviewNotifications(A)).toEqual([notice]);
    expect(await reviewNotifications(B)).toEqual([]);
    const rootNotices = await automaticApprovalNotices();
    expect(rootNotices).toMatchObject([
      {
        user_id: ROOT.id,
        title: '新帖已自动审核通过',
        content: `测试成员a · ${postInput().title}`,
        link: `/community/posts/${submitted.publicId}`,
        meta: { kind: 'auto_approved', postId: submitted.publicId },
        browser_push_pending: 0,
        browser_push_created_at: null,
      },
    ]);
    await db.query("UPDATE community_outbox SET status='pending',recipient_cursor='' WHERE kind='auto_approved'");
    while (await consumeCommunityEvent({ db, env })) {}
    expect(await automaticApprovalNotices()).toEqual(rootNotices);
    expect(
      Number((await db.query('SELECT consumed_tokens FROM community_review_daily_budget'))[0][0].consumed_tokens),
    ).toBe(1000);
  });
  it.each(['edit', 'republish'])('skips the Root notice on an automatic %s after manual publication', async (mode) => {
    const post = await published();
    const target = mode === 'republish'
      ? await run(withdrawPost, A, input({ postId: post.publicId, expectedRevision: post.revision }))
      : post;
    await reviewSubmit({ postId: post.publicId, expectedRevision: target.revision, title: '已公开帖子的修订' });
    await consumePostReview(reviewDependencies());
    while (await consumeCommunityEvent({ db, env })) {}
    expect((await postDetail({ user: ROOT, id: post.publicId, env, db })).title).toBe('已公开帖子的修订');
    expect(await automaticApprovalNotices()).toEqual([]);
  });
  it('hides the automatic approval notice after a role change or withdrawal', async () => {
    const submitted = await reviewSubmit({ kind: 'thought', title: '' });
    await consumePostReview(reviewDependencies());
    while (await consumeCommunityEvent({ db, env })) {}
    expect(await automaticApprovalNotices()).toMatchObject([{ content: '测试成员a' }]);
    await db.query("UPDATE user SET role='user' WHERE id=?", [ROOT.id]);
    expect(await automaticApprovalNotices()).toEqual([]);
    await db.query("UPDATE user SET role='root' WHERE id=?", [ROOT.id]);
    const post = await postDetail({ user: A, id: submitted.publicId, env, db });
    await run(withdrawPost, A, input({ postId: post.publicId, expectedRevision: post.revision }));
    expect(await automaticApprovalNotices()).toEqual([]);
  });
  it.each(['hold', 'failure', 'disabled', 'budget', 'expired'])(
    'falls back to manual review on %s without publishing',
    async (mode) => {
      await reviewSubmit();
      const dependencies = reviewDependencies(async () => {}, 'hold');
      if (mode === 'failure') dependencies.runSkill.mockRejectedValue(new Error('provider secret'));
      if (mode === 'disabled') dependencies.env = { ...reviewEnv, COMMUNITY_AI_REVIEW_ENABLED: 'false' };
      if (mode === 'budget') dependencies.env = { ...reviewEnv, COMMUNITY_AI_REVIEW_DAILY_BUDGET_TOKENS: '0' };
      if (mode === 'expired')
        await db.query(
          "UPDATE community_post_review_jobs SET status='processing',lease_until=DATE_SUB(NOW(6), INTERVAL 1 SECOND)",
        );
      await consumePostReview(dependencies);
      expect((await db.query('SELECT status FROM community_post_review_jobs'))[0][0].status).toBe('hold');
      expect((await db.query("SELECT * FROM community_posts WHERE status='published'"))[0]).toHaveLength(0);
      expect((await db.query("SELECT * FROM community_outbox WHERE kind='review'"))[0]).toHaveLength(1);
      if (['disabled', 'budget', 'expired'].includes(mode)) expect(dependencies.runSkill).not.toHaveBeenCalled();
    },
  );
  it.each(['withdraw', 'edit', 'reject', 'switch', 'lease'])('does not publish after concurrent %s', async (mode) => {
    const submitted = await reviewSubmit();
    const dependencies = reviewDependencies(async () => {
      if (mode === 'withdraw')
        await run(withdrawPost, A, input({ postId: submitted.publicId, expectedRevision: submitted.revision }));
      if (mode === 'edit')
        await reviewSubmit({ postId: submitted.publicId, expectedRevision: submitted.revision, body: '新修订' });
      if (mode === 'reject')
        await run(
          moderatePost,
          ROOT,
          input({
            postId: submitted.publicId,
            expectedRevision: submitted.revision,
            action: 'reject',
            reason: '人工审核',
          }),
        );
      if (mode === 'switch') dependencies.env = disabledEnv;
      if (mode === 'lease')
        await db.query('UPDATE community_post_review_jobs SET lease_until=DATE_SUB(NOW(6),INTERVAL 1 SECOND)');
    });
    const disabledEnv = { ...reviewEnv };
    if (mode === 'switch') {
      dependencies.env = disabledEnv;
      dependencies.runSkill = reviewDependencies(async () => {
        disabledEnv.COMMUNITY_AI_REVIEW_ENABLED = 'false';
      }).runSkill;
    }
    await consumePostReview(dependencies);
    expect((await db.query("SELECT * FROM community_moderation_actions WHERE reason='ai_pass'"))[0]).toHaveLength(0);
    expect((await db.query("SELECT * FROM community_posts WHERE status='published'"))[0]).toHaveLength(0);
  });
  it('keeps markup media on manual path and preserves the default-off behavior', async () => {
    await reviewSubmit({ body: '![image](https://example.com/image.png)' });
    await run(submitPost, A, postInput());
    expect((await db.query('SELECT * FROM community_post_review_jobs'))[0]).toHaveLength(0);
    expect((await db.query("SELECT * FROM community_outbox WHERE kind='review'"))[0]).toHaveLength(2);
  });
  it('serializes competing consumers across connections', async () => {
    await reviewSubmit();
    let enter, release;
    const entered = new Promise((resolve) => {
      enter = resolve;
    });
    const blocked = new Promise((resolve) => {
      release = resolve;
    });
    const firstDeps = reviewDependencies(async () => {
      enter();
      await blocked;
    });
    const firstRun = consumePostReview(firstDeps);
    await entered;
    const secondDeps = reviewDependencies();
    expect(await consumePostReview(secondDeps)).toBe(false);
    expect(secondDeps.runSkill).not.toHaveBeenCalled();
    release();
    await firstRun;
  });
  it('respects the shared daily budget across consecutive posts', async () => {
    await reviewSubmit();
    await reviewSubmit();
    const dependencies = reviewDependencies();
    dependencies.env = { ...reviewEnv, COMMUNITY_AI_REVIEW_DAILY_BUDGET_TOKENS: '48000' };
    await consumePostReview(dependencies);
    await consumePostReview(dependencies);
    expect(dependencies.runSkill).toHaveBeenCalledTimes(1);
    expect(
      (await db.query("SELECT * FROM community_post_review_jobs WHERE reason_code='budget_or_switch'"))[0],
    ).toHaveLength(1);
  });
  it('retains the conservative reservation when repair usage is missing', async () => {
    await reviewSubmit();
    const dependencies = reviewDependencies();
    const runModel = dependencies.runSkill;
    dependencies.runSkill = async (...args) => {
      await runModel(...args);
      const [rows] = await db.query('SELECT id FROM ai_executions');
      await db.query('INSERT INTO ai_provider_spans VALUES (?,?,?)', [randomUUID(), rows[0].id, 'missing']);
      await db.query('UPDATE ai_executions SET provider_call_count=2');
    };
    await consumePostReview(dependencies);
    expect(
      Number((await db.query('SELECT consumed_tokens FROM community_review_daily_budget'))[0][0].consumed_tokens),
    ).toBe(48000);
  });
  it('does not externalize a withdrawn revision after waiting for account admission', async () => {
    const submitted = await reviewSubmit();
    const dependencies = reviewDependencies();
    dependencies.withDispatch = async (_db, userId, callback) => {
      await run(withdrawPost, A, input({ postId: submitted.publicId, expectedRevision: submitted.revision }));
      return callback({ user: { id: userId, role: 'user' } });
    };
    await consumePostReview(dependencies);
    expect(dependencies.runSkill).not.toHaveBeenCalled();
  });
  it('does not call the model for an AI-restricted account', async () => {
    await reviewSubmit();
    await db.query(
      "INSERT INTO security_account_restrictions VALUES (1,'a','ai_lock',NULL,'test','active',NULL,NOW())",
    );
    const dependencies = reviewDependencies();
    await consumePostReview(dependencies);
    expect(dependencies.runSkill).not.toHaveBeenCalled();
    expect((await db.query('SELECT reason_code FROM community_post_review_jobs'))[0][0].reason_code).toBe(
      'account_restricted',
    );
  });
  it('checks new schema assertions against the migrated isolated database', async () => {
    const sql = await fs.readFile(new URL('../../migrations/schema-assertions.sql', import.meta.url), 'utf8');
    const statements = sql
      .split('\n')
      .filter((line) => line.includes("'community_review_") && line.startsWith('SELECT'));
    expect(statements.length).toBeGreaterThan(15);
    for (const statement of statements) expect((await db.query(statement))[0]).toEqual([]);
  });
  it('exposes AI review reasons only in the root moderation view', async () => {
    await reviewSubmit();
    await consumePostReview(reviewDependencies(async () => {}, 'hold'));
    const own = await ownPosts({ user: A, env, db });
    expect(own.items[0]).not.toHaveProperty('review');
    const adminView = await ownPosts({ user: ROOT, env, db, moderation: true });
    expect(adminView.items[0].review).toMatchObject({ status: 'hold', reasonCode: 'ai_hold' });
    await expect(ownPosts({ user: A, env, db, moderation: true })).rejects.toMatchObject({
      code: 'COMMUNITY_ACCESS_DENIED',
    });
  });
  it('deletion purges stored AI reasons and outstanding tasks', async () => {
    await reviewSubmit();
    await purgeCommunityFeedData(db, new Set(COMMUNITY_FEED_TABLES), A.id);
    expect((await db.query('SELECT * FROM community_post_review_jobs'))[0]).toHaveLength(0);
  });
  it('loads only the requested author post and its latest revision for editing', async () => {
    const target = await published(A);
    await published(A);
    const current = target;
    await run(
      submitPost,
      A,
      postInput({ postId: target.publicId, expectedRevision: current.revision, body: '新的待审核修改' }),
    );
    const page = await run(ownPosts, A, { postId: target.publicId, limit: 1 });
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({ publicId: target.publicId, body: '新的待审核修改', pending: true });
    expect((await run(ownPosts, B, { postId: target.publicId })).items).toEqual([]);
  });
  it('freezes approved activity rewards, blocks removed posts and serializes claims with rollback', async () => {
    const config = {
      slug: 'reward-test',
      nameZh: '活动',
      nameEn: 'Activity',
      descriptionZh: '',
      descriptionEn: '',
      enabled: true,
      sortOrder: 0,
      officialPinned: true,
      postTask: true,
      expectedRevision: 0,
      reward: {
        startsAt: new Date(Date.now() - 60000).toISOString(),
        endsAt: new Date(Date.now() + 60000).toISOString(),
        exp: 20,
        points: 50,
      },
    };
    await run(saveTopic, ROOT, input(config));
    const draft = await run(submitPost, A, postInput({ topics: ['reward-test'] }));
    expect((await taskRewardStates(db, A.id))[0].state).toBe('pending');
    await run(
      moderatePost,
      ROOT,
      input({ postId: draft.publicId, expectedRevision: draft.revision, action: 'approve', reason: 'ok' }),
    );
    expect((await taskRewardStates(db, A.id))[0]).toMatchObject({ state: 'claimable', exp: 20, points: 50 });
    expect((await taskRewardStates(db, B.id))[0].state).toBe('active');
    await expect(
      run(saveTopic, ROOT, input({ ...config, expectedRevision: 1, reward: { ...config.reward, points: 100 } })),
    ).rejects.toMatchObject({ code: 'COMMUNITY_REWARD_LOCKED' });
    let post = await postDetail({ user: A, id: draft.publicId, env, db });
    await run(
      moderatePost,
      ROOT,
      input({ postId: draft.publicId, expectedRevision: post.revision, action: 'remove', reason: 'test' }),
    );
    expect((await taskRewardStates(db, A.id))[0].state).toBe('unavailable');
    const [row] = await db.query('SELECT row_revision FROM community_posts WHERE public_id=?', [draft.publicId]);
    await run(
      moderatePost,
      ROOT,
      input({
        postId: draft.publicId,
        expectedRevision: Number(row[0].row_revision),
        action: 'restore',
        reason: 'test',
      }),
    );
    const grantExp = vi.fn(async () => ({ granted: 20 })),
      earnPoints = vi.fn(async () => true);
    async function claim(fail = false) {
      const c = await db.getConnection();
      try {
        await c.beginTransaction();
        const result = await claimTaskRewards(c, A.id, new Set(['reward-test']), {
          grantExp,
          earnPoints: fail
            ? async () => {
                throw new Error('rollback');
              }
            : earnPoints,
          userRole: 'user',
        });
        await c.commit();
        return result;
      } catch (e) {
        await c.rollback();
        throw e;
      } finally {
        c.release();
      }
    }
    await expect(claim(true)).rejects.toThrow('rollback');
    expect((await taskRewardStates(db, A.id))[0].state).toBe('claimable');
    grantExp.mockClear();
    const results = await Promise.all([claim(), claim()]);
    expect(results.flat().filter((x) => x.status === 'claimed')).toHaveLength(1);
    expect(grantExp).toHaveBeenCalledTimes(1);
    expect(earnPoints).toHaveBeenCalledTimes(1);
    expect(earnPoints.mock.calls[0][5]).toMatchObject({
      policyVersion: 'community-task-v1',
      meta: { topicName: { zh: config.nameZh, en: config.nameEn } },
    });
    expect((await taskRewardStates(db, A.id))[0].state).toBe('claimed');
  });
  it('does not award submissions outside the activity window', async () => {
    const now = Date.now();
    await run(
      saveTopic,
      ROOT,
      input({
        slug: 'future-reward',
        nameZh: '未来',
        nameEn: 'Future',
        descriptionZh: '',
        descriptionEn: '',
        enabled: true,
        sortOrder: 0,
        officialPinned: true,
        postTask: true,
        expectedRevision: 0,
        reward: {
          startsAt: new Date(now + 60000).toISOString(),
          endsAt: new Date(now + 120000).toISOString(),
          exp: 0,
          points: 50,
        },
      }),
    );
    const draft = await run(submitPost, A, postInput({ topics: ['future-reward'] }));
    await run(
      moderatePost,
      ROOT,
      input({ postId: draft.publicId, expectedRevision: draft.revision, action: 'approve', reason: 'ok' }),
    );
    const [awards] = await db.query('SELECT * FROM community_task_awards WHERE user_id=?', [A.id]);
    expect(awards).toHaveLength(0);
    expect((await taskRewardStates(db, A.id))[0].state).toBe('upcoming');
  });
  it('allows approval after the deadline, but not rejected or late submissions', async () => {
    const now = Date.now();
    const config = {
      slug: 'deadline-reward',
      nameZh: '截止测试',
      nameEn: 'Deadline',
      descriptionZh: '',
      descriptionEn: '',
      enabled: true,
      sortOrder: 0,
      officialPinned: true,
      postTask: true,
      expectedRevision: 0,
      reward: {
        startsAt: new Date(now - 120000).toISOString(),
        endsAt: new Date(now - 60000).toISOString(),
        exp: 20,
        points: 0,
      },
    };
    await run(saveTopic, ROOT, input(config));
    const timely = await run(submitPost, A, postInput({ topics: [config.slug] }));
    await db.query(
      'UPDATE community_post_revisions SET created_at=FROM_UNIXTIME(?/1000) WHERE post_id=(SELECT id FROM community_posts WHERE public_id=?)',
      [now - 90000, timely.publicId],
    );
    await run(
      moderatePost,
      ROOT,
      input({ postId: timely.publicId, expectedRevision: timely.revision, action: 'approve', reason: 'ok' }),
    );
    expect((await taskRewardStates(db, A.id))[0].state).toBe('claimable');
    const rejected = await run(submitPost, B, postInput({ topics: [config.slug] }));
    await db.query(
      'UPDATE community_post_revisions SET created_at=FROM_UNIXTIME(?/1000) WHERE post_id=(SELECT id FROM community_posts WHERE public_id=?)',
      [now - 90000, rejected.publicId],
    );
    await run(
      moderatePost,
      ROOT,
      input({
        postId: rejected.publicId,
        expectedRevision: rejected.revision,
        action: 'reject',
        reason: 'not eligible',
      }),
    );
    expect((await taskRewardStates(db, B.id))[0].state).toBe('ended');
    const late = await run(submitPost, B, postInput({ topics: [config.slug] }));
    await run(
      moderatePost,
      ROOT,
      input({ postId: late.publicId, expectedRevision: late.revision, action: 'approve', reason: 'ok' }),
    );
    expect((await taskRewardStates(db, B.id))[0].state).toBe('ended');
  });
  it('persists comment likes, deduplicates retries and rejects deleted or cross-post comments', async () => {
    const post = await published();
    const comment = await run(createComment, B, input({ postId: post.publicId, body: 'A useful answer' }));
    const like = input({ postId: post.publicId, commentId: comment.publicId, liked: true });
    await run(commentState, A, like);
    expect((await run(commentState, A, like)).likeCount).toBe(1);
    const page = await run(listComments, A, { postId: post.publicId });
    expect(page.items[0]).toMatchObject({ liked: true, likeCount: 1 });
    expect((await run(listComments, B, { postId: post.publicId })).items[0]).toMatchObject({
      liked: false,
      likeCount: 1,
    });
    expect((await run(commentState, A, input({ ...like, requestId: randomUUID(), liked: false }))).likeCount).toBe(0);
    const another = await published();
    await expect(
      run(commentState, A, input({ postId: another.publicId, commentId: comment.publicId, liked: true })),
    ).rejects.toMatchObject({ code: 'COMMUNITY_CONTENT_UNAVAILABLE' });
    await run(
      withdrawComment,
      B,
      input({ postId: post.publicId, commentId: comment.publicId, expectedRevision: page.items[0].revision }),
    );
    await expect(run(commentState, A, input({ ...like, requestId: randomUUID() }))).rejects.toMatchObject({
      code: 'COMMUNITY_CONTENT_UNAVAILABLE',
    });
  });

  it('allows resolving help-topic posts regardless of legacy kind and rejects other topics', async () => {
    const help = await run(submitPost, ROOT, postInput({ kind: 'share', title: '' }));
    const detail = await postDetail({ user: ROOT, id: help.publicId, env, db });
    const result = await run(
      resolveQuestion,
      ROOT,
      input({ postId: help.publicId, expectedRevision: detail.revision, resolved: true }),
    );
    expect(result.resolved).toBe(true);
    const other = await run(submitPost, ROOT, postInput({ topics: [] }));
    const otherDetail = await postDetail({ user: ROOT, id: other.publicId, env, db });
    await expect(
      run(
        resolveQuestion,
        ROOT,
        input({ postId: other.publicId, expectedRevision: otherDetail.revision, resolved: true }),
      ),
    ).rejects.toMatchObject({ code: 'COMMUNITY_INVALID_INPUT' });
  });

  it('notifies administrators for a pending revision and the author after approval', async () => {
    const post = await run(submitPost, A, postInput());
    while (await consumeCommunityEvent({ db, env })) {}
    const [alerts] = await db.query(
      "SELECT * FROM notification WHERE user_id=? AND source_type='community_feed_review'",
      [ROOT.id],
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0].title).toBe('有新帖子待审核');
    expect(alerts[0].content).toBe('怎样整理资料？');
    expect(alerts[0].link).toBe('/community/moderation');
    expect(
      (
        await db.query(
          `SELECT * FROM notification WHERE ${feedNotificationVisibleSql(true)} AND source_type='community_feed_review'`,
        )
      )[0],
    ).toHaveLength(1);
    const approved = await run(
      moderatePost,
      ROOT,
      input({ postId: post.publicId, expectedRevision: post.revision, action: 'approve', reason: '通过' }),
    );
    while (await consumeCommunityEvent({ db, env })) {}
    const [notice] = await reviewNotifications(A);
    expect(notice).toMatchObject({
      content: '通过',
      link: `/community/posts/${post.publicId}`,
      meta: { kind: 'result', action: 'approve' },
    });
    expect(
      (
        await db.query(
          `SELECT * FROM notification WHERE ${feedNotificationVisibleSql(true)} AND source_type='community_feed_review'`,
        )
      )[0],
    ).toHaveLength(0);
    await run(withdrawPost, A, input({ postId: post.publicId, expectedRevision: approved.revision }));
    expect(await reviewNotifications(A)).toEqual([{ ...notice, link: '/community/manage?tab=results' }]);
  });
  it('manages topics with root authorization, revisions and replay-safe receipts', async () => {
    const draft = input({
      slug: 'mid-autumn',
      nameZh: '中秋',
      nameEn: 'Mid-Autumn',
      descriptionZh: '记录团圆',
      descriptionEn: 'Share a moment',
      enabled: true,
      sortOrder: -10,
      officialPinned: true,
      postTask: true,
      expectedRevision: 0,
    });
    await expect(run(saveTopic, A, draft)).rejects.toMatchObject({ status: 403 });
    const saved = await run(saveTopic, ROOT, draft);
    expect(saved.revision).toBe(1);
    expect(await run(saveTopic, ROOT, draft)).toEqual(saved);
    await expect(run(saveTopic, ROOT, { ...draft, requestId: randomUUID() })).rejects.toMatchObject({
      code: 'COMMUNITY_REVISION_CONFLICT',
    });
    expect((await listTopics({ user: A, db, env })).find((t) => t.slug === 'mid-autumn')).toMatchObject({
      postTask: true,
      officialPinned: true,
    });
    await run(saveTopic, ROOT, { ...draft, requestId: randomUUID(), expectedRevision: 1, enabled: false });
    expect((await listTopics({ user: A, db, env })).some((t) => t.slug === 'mid-autumn')).toBe(false);
    await expect(topicDetail({ user: A, slug: 'mid-autumn', db, env })).rejects.toMatchObject({ status: 404 });
    await expect(run(submitPost, A, postInput({ topics: ['mid-autumn'] }))).rejects.toMatchObject({
      code: 'COMMUNITY_TOPIC_UNAVAILABLE',
    });
    await run(saveTopic, ROOT, { ...draft, requestId: randomUUID(), expectedRevision: 2, enabled: true });
  });
  it('counts task participation from current public topic revisions, never another member or a withdrawn post', async () => {
    await run(
      saveTopic,
      ROOT,
      input({
        slug: 'mid-autumn',
        nameZh: '中秋',
        nameEn: 'Mid-Autumn',
        descriptionZh: '记录团圆',
        descriptionEn: 'Share',
        enabled: true,
        sortOrder: -10,
        officialPinned: true,
        postTask: true,
        expectedRevision: 0,
      }),
    );
    const detail = () => topicDetail({ user: A, slug: 'mid-autumn', db, env });
    expect((await detail()).participation).toBe('not_started');
    const post = await run(submitPost, A, postInput({ topics: ['mid-autumn'] }));
    expect(await detail()).toMatchObject({ participation: 'pending_review', postCount: 0 });
    expect((await topicDetail({ user: B, slug: 'mid-autumn', db, env })).participation).toBe('not_started');
    await run(
      moderatePost,
      ROOT,
      input({ postId: post.publicId, expectedRevision: post.revision, action: 'approve', reason: '通过' }),
    );
    expect(await detail()).toMatchObject({
      participation: 'completed',
      participationPostId: post.publicId,
      postCount: 1,
    });
    const published = await postDetail({ user: A, id: post.publicId, db, env });
    await run(withdrawPost, A, input({ postId: post.publicId, expectedRevision: published.revision }));
    expect(await detail()).toMatchObject({ participation: 'not_started', postCount: 0 });
  });
  it('community members have a public home without an opt-in or an options row', async () => {
    const member = await identity(db, A.id);
    const page = await publicProfile({ user: B, id: member.userPublicId, db, env });
    expect(page.isOwn).toBe(false);
    expect(page.interests).toEqual([]);
    expect(page.posts.items).toEqual([]);
    expect(page).not.toHaveProperty('email');
    await run(relation, B, input({ userPublicId: member.userPublicId, action: 'follow', enabled: true }));
    await updateProfileOptions({
      user: A,
      db,
      env,
      input: input({ expectedRevision: 0, enabled: false, interests: ['ideas'], featuredPosts: [] }),
    });
    expect((await publicProfile({ user: B, id: member.userPublicId, db, env })).following).toBe(true);
  });
  it('schema installation is repeatable and feed fails closed', async () => {
    expect(await communityFeedSchemaReady(db)).toBe(true);
    await expect(submitPost({ user: A, input: postInput(), env: {}, db })).rejects.toMatchObject({
      code: 'COMMUNITY_CLOSED',
    });
  });
  it('prefers selected posts in both user-card views and fills with visible recent posts', async () => {
    const selected = await published();
    const older = await published();
    const recent = await published();
    const member = await identity(db, A.id);
    const select = async (featuredPosts) => {
      const { revision } = await profileOptions({ user: A, db, env });
      await updateProfileOptions({
        user: A,
        db,
        env,
        input: input({ expectedRevision: revision, featuredPosts }),
      });
    };
    const card = () => publicProfile({ user: B, id: member.communityId, input: { view: 'card' }, db, env });
    const posts = () => publicProfile({
      user: B, id: member.userPublicId, input: { view: 'preview-posts' }, db, env,
    });
    const preview = ({ publicId, title, body }) => ({ publicId, title, excerpt: body });
    expect((await card()).previewPosts).toEqual([preview(recent), preview(older)]);
    await select([selected.publicId]);
    expect(await card()).toMatchObject({
      userPublicId: member.userPublicId,
      following: false,
      previewPosts: [preview(selected), preview(recent)],
    });
    expect(await posts()).toEqual({ previewPosts: [preview(selected), preview(recent)] });
    await select([recent.publicId, selected.publicId]);
    expect((await card()).previewPosts).toEqual([preview(recent), preview(selected)]);
    await select([recent.publicId]);
    expect((await card()).previewPosts).toEqual([preview(recent), preview(older)]);
    await run(withdrawPost, A, input({ postId: recent.publicId, expectedRevision: recent.revision }));
    expect((await card()).previewPosts).toEqual([preview(older), preview(selected)]);
    await run(relation, B, input({ userPublicId: member.userPublicId, action: 'block', enabled: true }));
    await expect(card()).rejects.toMatchObject({ status: 404 });
    await expect(posts()).rejects.toMatchObject({ status: 404 });
  });

  it('shares frozen leaderboard honors between visible cards and public profiles', async () => {
    const member = await identity(db, A.id);
    const cardEnv = { ...env, POINTS_LEADERBOARD_OPEN_WEEK: '2020-01-06' };
    const card = () => publicProfile({ user: B, id: member.communityId, input: { view: 'card' }, db, env: cardEnv });
    const home = (input = {}) => publicProfile({ user: B, id: member.userPublicId, input, db, env: cardEnv });
    expect((await card()).leaderboardHonors).toEqual([]);
    expect((await home()).leaderboardHonors).toEqual([]);

    const migration = await fs.readFile(new URL('../../migrations/20261116_points_leaderboard.sql', import.meta.url), 'utf8');
    for (const statement of localSqlStatements(migration)) await db.query(statement);
    await db.query('CREATE TABLE IF NOT EXISTS security_account_bans (user_id VARCHAR(255) CHARACTER SET utf8 PRIMARY KEY, is_active TINYINT NOT NULL)');
    const now = new Date();
    const week = leaderboardRange('week', now, true);
    const month = leaderboardRange('month', now, true);
    await db.query(
      "INSERT INTO leaderboard_periods (board, period_key, period_end, mode, state) VALUES ('week', ?, ?, 'observation', 'complete'), ('month', ?, ?, 'observation', 'frozen')",
      [week.start, week.end, month.start, month.end],
    );
    await db.query(
      "INSERT INTO leaderboard_results (board, period_key, user_id, position, score, active_days) VALUES ('week', ?, ?, 3, 12, 1), ('month', ?, ?, 10, 12, 1)",
      [week.start, A.id, month.start, A.id],
    );
    const honors = [{ board: 'week', rank: 3, range: week }, { board: 'month', rank: 10, range: month }];
    expect((await card()).leaderboardHonors).toEqual(honors);
    expect((await home()).leaderboardHonors).toEqual(honors);
    expect(await home({ summary: 'true' })).not.toHaveProperty('leaderboardHonors');
    await db.query('INSERT INTO community_chat_blocks (id,user_id,blocked_user_id) VALUES (?,?,?)', [randomUUID(), A.id, B.id]);
    await expect(card()).rejects.toMatchObject({ code: 'COMMUNITY_CONTENT_UNAVAILABLE' });
    await expect(home()).rejects.toMatchObject({ code: 'COMMUNITY_CONTENT_UNAVAILABLE' });
  });
  it('pending drafts stay private and revision approval publishes only the exact version', async () => {
    const p = await run(submitPost, A, postInput());
    expect((await listPosts({ user: B, env, db })).items).toEqual([]);
    await run(
      moderatePost,
      ROOT,
      input({ postId: p.publicId, expectedRevision: 1, action: 'approve', reason: '通过' }),
    );
    const before = await postDetail({ user: B, id: p.publicId, env, db });
    const edit = await run(
      submitPost,
      A,
      postInput({ postId: p.publicId, expectedRevision: before.revision, body: '待审核的新内容' }),
    );
    expect((await postDetail({ user: B, id: p.publicId, env, db })).body).toBe('希望交流可行的办法。');
    await expect(
      run(
        moderatePost,
        ROOT,
        input({ postId: p.publicId, expectedRevision: before.revision, action: 'approve', reason: '旧审核' }),
      ),
    ).rejects.toMatchObject({ code: 'COMMUNITY_REVISION_CONFLICT' });
    await run(
      moderatePost,
      ROOT,
      input({ postId: p.publicId, expectedRevision: edit.revision, action: 'approve', reason: '新版通过' }),
    );
    expect((await postDetail({ user: B, id: p.publicId, env, db })).body).toBe('待审核的新内容');
  });
  it('approval accepts an omitted note and records a default while rejection requires a reason', async () => {
    const p = await run(submitPost, A, postInput());
    await expect(
      run(
        moderatePost,
        ROOT,
        input({ postId: p.publicId, expectedRevision: p.revision, action: 'reject', reason: '  ' }),
      ),
    ).rejects.toMatchObject({ code: 'COMMUNITY_INVALID_INPUT' });
    await run(moderatePost, ROOT, input({ postId: p.publicId, expectedRevision: p.revision, action: 'approve' }));
    expect((await postDetail({ user: B, id: p.publicId, env, db })).status).toBe('published');
    const [actions] = await db.query(
      "SELECT reason FROM community_moderation_actions WHERE action='approve' AND subject_id=?",
      [A.id],
    );
    expect(actions.map((x) => x.reason)).toContain('审批通过');
    const pending = await run(submitPost, B, postInput());
    await run(
      moderatePost,
      ROOT,
      input({ postId: pending.publicId, expectedRevision: pending.revision, action: 'reject', reason: '请补充说明' }),
    );
    while (await consumeCommunityEvent({ db, env })) {}
    expect(await reviewNotifications(B)).toMatchObject([
      { content: '请补充说明', link: '/community/manage?tab=results', meta: { kind: 'result', action: 'reject' } },
    ]);
  });
  it('puts rejected posts first for their author with reasons, dates and visible responses', async () => {
    const first = await run(submitPost, A, postInput());
    const second = await run(submitPost, A, postInput());
    const live = await published(A);
    const removed = await published(A);
    for (const [target, reason] of [
      [first, '正文含有联系方式'],
      [second, '标题和正文不符'],
    ])
      await run(
        moderatePost,
        ROOT,
        input({ postId: target.publicId, expectedRevision: target.revision, action: 'reject', reason }),
      );
    await run(
      moderatePost,
      ROOT,
      input({ postId: removed.publicId, expectedRevision: removed.revision, action: 'remove', reason: '没有注明来源' }),
    );
    await run(createComment, B, input({ postId: live.publicId, body: 'reply' }));
    const expected = [second, first, removed, live].map((post) => post.publicId);
    const pages = [];
    let before;
    do {
      const page = await run(ownPosts, A, { order: 'attention', limit: 1, ...(before ? { before } : {}) });
      pages.push(...page.items);
      before = page.nextCursor;
    } while (before && pages.length < 10);
    expect(pages.map((post) => post.publicId)).toEqual(expected);
    expect(pages[0]).toMatchObject({ displayStatus: 'rejected', decision: { reason: '标题和正文不符' } });
    expect(pages[2]).toMatchObject({ displayStatus: 'removed', decision: { reason: '没有注明来源' } });
    expect(pages[3]).toMatchObject({ displayStatus: 'published', commentCount: 1, likeCount: 0 });
    expect(pages[3]).not.toHaveProperty('decision');
    expect(pages[3].publishedAt).toBeTruthy();
    expect(pages[0].submittedAt).toBeTruthy();
    await run(appeal, A, input({ actionId: pages[0].decision.actionId, body: '请复核' }));
    expect((await run(ownPosts, A, { postId: second.publicId })).items[0].decision.appealStatus).toBe('pending');
    // 智能体沿用只含数字的时间游标，未传排序时顺序不变。
    const byTime = await run(ownPosts, A, { limit: 2 });
    expect(byTime.items.map((post) => post.publicId)).toEqual([removed.publicId, live.publicId]);
    expect(byTime.nextCursor).toMatch(/^\d+$/);
  });
  it('hides deleted post results and disables unavailable comment destinations', async () => {
    const p = await published();
    const comment = await run(createComment, B, input({ postId: p.publicId, body: 'reply' }));
    expect((await ownComments({ user: B, env, db })).items[0]).toMatchObject({
      canOpen: 1,
      createdAt: expect.anything(),
    });
    await run(
      withdrawComment,
      B,
      input({
        postId: p.publicId,
        commentId: comment.publicId,
        expectedRevision: (await ownComments({ user: B, env, db })).items[0].revision,
      }),
    );
    expect((await ownComments({ user: B, env, db })).items).toEqual([]);
    expect((await results({ user: A, env, db })).items[0].canOpen).toBe(1);
    await run(deletePost, A, input({ postId: p.publicId, expectedRevision: p.revision }));
    expect((await results({ user: A, env, db })).items).toEqual([]);
    expect((await ownComments({ user: B, env, db })).items).toEqual([]);
    const other = await published();
    await run(createComment, B, input({ postId: other.publicId, body: 'reply' }));
    await run(withdrawPost, A, input({ postId: other.publicId, expectedRevision: other.revision }));
    expect((await ownComments({ user: B, env, db })).items[0]).toMatchObject({ postTitle: null, canOpen: 0 });
  });
  it('same request has one result under concurrency and cannot be reused with another body', async () => {
    const body = postInput();
    const all = await Promise.all(Array.from({ length: 4 }, () => run(submitPost, A, body)));
    expect(new Set(all.map((x) => x.publicId)).size).toBe(1);
    await expect(run(submitPost, A, { ...body, body: 'different' })).rejects.toMatchObject({
      code: 'COMMUNITY_REQUEST_REUSED',
    });
  });
  it('withdrawal defeats late approval, works read-only, and never restores through moderation', async () => {
    const p = await run(submitPost, A, postInput());
    await withdrawPost({ user: A, input: input({ postId: p.publicId, expectedRevision: p.revision }), db, env: {} });
    await expect(
      run(moderatePost, ROOT, input({ postId: p.publicId, expectedRevision: 2, action: 'approve', reason: 'late' })),
    ).rejects.toMatchObject({ code: 'COMMUNITY_CONTENT_UNAVAILABLE' });
  });
  it('republishes a withdrawn post through a new review without exposing the old version', async () => {
    const original = await published();
    const withdrawn = await run(
      withdrawPost,
      A,
      input({ postId: original.publicId, expectedRevision: original.revision }),
    );
    const payload = postInput({
      postId: original.publicId,
      expectedRevision: withdrawn.revision,
      title: '重新整理后发布',
    });
    await expect(run(submitPost, B, payload)).rejects.toMatchObject({ code: 'COMMUNITY_CONTENT_UNAVAILABLE' });
    const submitted = await run(submitPost, A, payload);
    expect(submitted).toMatchObject({ publicId: original.publicId, status: 'pending_review' });
    expect(
      (await ownPosts({ user: A, env, db })).items.find((item) => item.publicId === original.publicId),
    ).toMatchObject({
      status: 'pending_review',
      displayStatus: 'pending_review',
      hasPublishedVersion: false,
      title: '重新整理后发布',
    });
    await expect(postDetail({ user: B, id: original.publicId, env, db })).rejects.toMatchObject({
      code: 'COMMUNITY_CONTENT_UNAVAILABLE',
    });
    await expect(
      run(
        moderatePost,
        ROOT,
        input({
          postId: original.publicId,
          expectedRevision: original.revision,
          action: 'approve',
          reason: '迟到审批',
        }),
      ),
    ).rejects.toMatchObject({ code: 'COMMUNITY_REVISION_CONFLICT' });
    const rejected = await run(
      moderatePost,
      ROOT,
      input({ postId: original.publicId, expectedRevision: submitted.revision, action: 'reject', reason: '补充说明' }),
    );
    await expect(postDetail({ user: B, id: original.publicId, env, db })).rejects.toMatchObject({
      code: 'COMMUNITY_CONTENT_UNAVAILABLE',
    });
    const revised = await run(
      submitPost,
      A,
      postInput({ postId: original.publicId, expectedRevision: rejected.revision, title: '补充后的版本' }),
    );
    await run(
      moderatePost,
      ROOT,
      input({ postId: original.publicId, expectedRevision: revised.revision, action: 'approve', reason: '通过' }),
    );
    expect(await postDetail({ user: B, id: original.publicId, env, db })).toMatchObject({ title: '补充后的版本' });
    expect(
      (await ownPosts({ user: A, env, db })).items.filter((item) => item.publicId === original.publicId),
    ).toHaveLength(1);
  });
  it('lets root republish directly but never edit a deleted post', async () => {
    const original = await published(ROOT);
    const withdrawn = await run(
      withdrawPost,
      ROOT,
      input({ postId: original.publicId, expectedRevision: original.revision }),
    );
    const republished = await run(
      submitPost,
      ROOT,
      postInput({ postId: original.publicId, expectedRevision: withdrawn.revision, title: '管理员重新发布' }),
    );
    expect(republished.status).toBe('published');
    expect(await postDetail({ user: A, id: original.publicId, env, db })).toMatchObject({ title: '管理员重新发布' });
    const withdrawnAgain = await run(
      withdrawPost,
      ROOT,
      input({ postId: original.publicId, expectedRevision: republished.revision }),
    );
    const deleted = await run(
      deletePost,
      ROOT,
      input({ postId: original.publicId, expectedRevision: withdrawnAgain.revision }),
    );
    await expect(
      run(submitPost, ROOT, postInput({ postId: original.publicId, expectedRevision: deleted.revision })),
    ).rejects.toMatchObject({ code: 'COMMUNITY_CONTENT_UNAVAILABLE' });
  });
  it('directly deletes published, pending and locked posts without allowing late approval', async () => {
    for (const state of ['published', 'pending', 'locked']) {
      let post = state === 'pending' ? await run(submitPost, A, postInput()) : await published();
      if (state === 'locked') {
        const locked = await run(
          moderatePost,
          ROOT,
          input({ postId: post.publicId, expectedRevision: post.revision, action: 'lock', reason: '暂停讨论' }),
        );
        post = { ...post, revision: locked.revision };
      }
      const args = { postId: post.publicId, expectedRevision: post.revision };
      await expect(run(deletePost, B, input(args))).rejects.toMatchObject({ code: 'COMMUNITY_CONTENT_UNAVAILABLE' });
      const deleted = await run(deletePost, A, input(args));
      expect(deleted.status).toBe('deleted');
      expect((await ownPosts({ user: A, env, db })).items.some((item) => item.publicId === post.publicId)).toBe(false);
      expect((await listPosts({ user: B, env, db })).items.some((item) => item.publicId === post.publicId)).toBe(false);
      await expect(postDetail({ user: B, id: post.publicId, env, db })).rejects.toMatchObject({
        code: 'COMMUNITY_CONTENT_UNAVAILABLE',
      });
      await expect(
        run(
          moderatePost,
          ROOT,
          input({ ...args, expectedRevision: deleted.revision, action: 'approve', reason: 'late' }),
        ),
      ).rejects.toMatchObject({ code: 'COMMUNITY_CONTENT_UNAVAILABLE' });
      const [rows] = await db.query('SELECT pending_revision_id FROM community_posts WHERE public_id=?', [
        post.publicId,
      ]);
      expect(rows[0].pending_revision_id).toBeNull();
    }
  });
  it('keeps withdrawn posts in the owner list only and enforces owner deletion and revision checks', async () => {
    const p = await published();
    const args = { postId: p.publicId, expectedRevision: p.revision };
    const withdrawn = await run(withdrawPost, A, input(args));
    const own = await ownPosts({ user: A, env, db });
    expect(own.items.find((item) => item.publicId === p.publicId)).toMatchObject({
      status: 'withdrawn',
      displayStatus: 'withdrawn',
      hasPublishedVersion: false,
    });
    expect((await listPosts({ user: B, env, db })).items.some((item) => item.publicId === p.publicId)).toBe(false);
    await expect(run(deletePost, B, input({ ...args, expectedRevision: withdrawn.revision }))).rejects.toMatchObject({
      code: 'COMMUNITY_CONTENT_UNAVAILABLE',
    });
    await expect(run(deletePost, A, input(args))).rejects.toMatchObject({ code: 'COMMUNITY_REVISION_CONFLICT' });
    const request = input({ ...args, expectedRevision: withdrawn.revision });
    const deleted = await deletePost({ user: A, input: request, db, env: {} });
    expect(deleted.status).toBe('deleted');
    expect(await deletePost({ user: A, input: request, db, env: {} })).toEqual(deleted);
    expect((await ownPosts({ user: A, env, db })).items.some((item) => item.publicId === p.publicId)).toBe(false);
    await expect(run(withdrawPost, A, input({ ...args, expectedRevision: deleted.revision }))).rejects.toMatchObject({
      code: 'COMMUNITY_CONTENT_UNAVAILABLE',
    });
    await expect(
      run(
        moderatePost,
        ROOT,
        input({ ...args, expectedRevision: deleted.revision, action: 'restore', reason: 'restore' }),
      ),
    ).rejects.toMatchObject({ code: 'COMMUNITY_CONTENT_UNAVAILABLE' });
    await expect(postDetail({ user: A, id: p.publicId, env, db })).rejects.toMatchObject({
      code: 'COMMUNITY_CONTENT_UNAVAILABLE',
    });
  });
  it('root comment withdrawal preserves replies; cross-post replies are denied', async () => {
    const p = await published(),
      other = await published();
    const c = await run(createComment, B, input({ postId: p.publicId, body: '建议分主题' }));
    await run(createComment, A, input({ postId: p.publicId, body: '谢谢', replyTo: c.publicId }));
    await run(withdrawComment, B, input({ postId: p.publicId, commentId: c.publicId, expectedRevision: 1 }));
    const roots = await run(listComments, A, { postId: p.publicId });
    expect(roots.items[0].body).toBe('');
    expect(roots.items[0].replyCount).toBe(1);
    expect((await run(listComments, A, { postId: p.publicId, root: c.publicId })).items).toHaveLength(1);
    await expect(
      run(createComment, A, input({ postId: other.publicId, body: 'bad', replyTo: c.publicId })),
    ).rejects.toMatchObject({ code: 'COMMUNITY_CONTENT_UNAVAILABLE' });
  });
  it('lock and comment race has a valid serial outcome; subsequent comments fail', async () => {
    const p = await published();
    await Promise.allSettled([
      run(createComment, B, input({ postId: p.publicId, body: '同时评论' })),
      run(
        moderatePost,
        ROOT,
        input({ postId: p.publicId, expectedRevision: p.revision, action: 'lock', reason: '暂停讨论' }),
      ),
    ]);
    await expect(run(createComment, B, input({ postId: p.publicId, body: 'late' }))).rejects.toMatchObject({
      code: 'COMMUNITY_THREAD_LOCKED',
    });
  });
  it('scopes account counts and pages to the viewer and exposes only authorized avatar paths', async () => {
    const { userPublicId } = await identity(db, A.id);
    const other = await identity(db, B.id);
    const mine = (user, kind) => relationList({ db, user, env, input: { scope: 'me', kind } });
    expect(await mine(A, 'summary')).toEqual({ followingCount: 0, followerCount: 0 });
    await db.query('UPDATE user SET head_picture=? WHERE id=?', ['private-avatar', B.id]);
    await run(relation, B, input({ userPublicId, action: 'follow', enabled: true }));
    expect(await mine(A, 'summary')).toEqual({ followingCount: 0, followerCount: 1 });
    expect(await mine(B, 'summary')).toEqual({ followingCount: 1, followerCount: 0 });
    const page = await mine(A, 'followers');
    expect(page.items).toMatchObject([{ userPublicId: other.userPublicId, avatar: `/api/community/profiles/${other.userPublicId}/avatar` }]);
    expect(JSON.stringify(page)).not.toContain('private-avatar');
    expect(await relationList({ db, user: A, env, input: { userPublicId, kind: 'followers' } })).toEqual(page);
    expect((await mine(B, 'following')).items).toMatchObject([{ userPublicId, avatar: '' }]);
    await expect(mine(null, 'summary')).rejects.toMatchObject({ status: 403 });
    await expect(relationList({ db, user: B, env, input: { scope: 'me', kind: 'summary', userPublicId } }))
      .rejects.toMatchObject({ code: 'COMMUNITY_INVALID_INPUT' });
    await db.query("UPDATE user SET role='visitor' WHERE id=?", [B.id]);
    expect((await mine(A, 'summary')).followerCount).toBe(0);
    expect((await mine(A, 'followers')).items).toEqual([]);
  });
  it('sends one inbox-only follow notice per pair, including across retries and re-follows', async () => {
    const { userPublicId } = await identity(db, A.id);
    const follow = (enabled = true) => input({ userPublicId, action: 'follow', enabled });
    const request = follow();
    await Promise.all([run(relation, B, request), run(relation, B, follow())]);
    await run(relation, B, request);
    const visible = async () => (await db.query(
      `SELECT * FROM notification WHERE del_flag=0 AND ${feedNotificationVisibleSql(true)}`,
    ))[0];
    const [notice] = await visible();
    expect(notice).toMatchObject({
      type: 'community_feed', user_id: A.id, title: '测试成员b 关注了你', link: null, is_read: 0,
      source_type: 'community_feed_follow', source_id: (await identity(db, B.id)).userPublicId,
      browser_push_pending: 0, browser_push_created_at: null,
      meta: { kind: 'follow', actorName: '测试成员b' },
    });
    await db.query('UPDATE notification SET is_read=1 WHERE id=?', [notice.id]);
    await run(relation, B, follow(false));
    await run(relation, B, follow());
    expect(await visible()).toMatchObject([{ id: notice.id, is_read: 1 }]);
    await db.query('UPDATE notification SET del_flag=1 WHERE id=?', [notice.id]);
    await run(relation, B, follow(false));
    await run(relation, B, follow());
    expect(await visible()).toHaveLength(0);
    await run(relation, ROOT, follow());
    expect(await visible()).toMatchObject([{ user_id: A.id, title: '测试成员root 关注了你' }]);
  });
  it('respects disabled inboxes, does not backfill existing follows and hides blocked or deleted actors', async () => {
    const { userPublicId } = await identity(db, A.id);
    const follow = () => input({ userPublicId, action: 'follow', enabled: true });
    await db.query('UPDATE user SET preferences=? WHERE id=?', [JSON.stringify({ notificationsInApp: false }), A.id]);
    await run(relation, B, follow());
    await db.query("UPDATE user SET preferences='{}' WHERE id=?", [A.id]);
    await run(relation, B, follow());
    expect((await db.query('SELECT id FROM notification'))[0]).toHaveLength(0);
    await run(relation, ROOT, follow());
    const unread = async () => (await db.query(
      `SELECT id FROM notification WHERE is_read=0 AND ${feedNotificationVisibleSql(true)}`,
    ))[0];
    expect(await unread()).toHaveLength(1);
    await db.query("UPDATE user SET del_flag='1' WHERE id=?", [ROOT.id]);
    expect(await unread()).toHaveLength(0);
  });
  it('block invalidates discovery and relationships', async () => {
    const p = await published();
    const author = p.author.userPublicId;
    await run(relation, B, input({ userPublicId: author, action: 'follow', enabled: true }));
    await run(relation, B, input({ userPublicId: author, action: 'block', enabled: true }));
    expect((await db.query(`SELECT id FROM notification WHERE ${feedNotificationVisibleSql(true)}`))[0]).toHaveLength(0);
    expect((await listPosts({ user: B, env, db })).items).toEqual([]);
    expect((await db.query('SELECT * FROM community_follows'))[0]).toHaveLength(0);
    await expect(
      run(relation, B, input({ userPublicId: author, action: 'follow', enabled: true })),
    ).rejects.toMatchObject({ code: 'COMMUNITY_CONTENT_UNAVAILABLE' });
  });
  it('comment event retries do not duplicate notifications and removed sources leave unread', async () => {
    const p = await published();
    await db.query("UPDATE community_outbox SET status='done'");

    await run(createComment, B, input({ postId: p.publicId, body: '评论' }));
    await consumeCommunityEvent({ db, env });
    await db.query("UPDATE community_outbox SET status='pending',recipient_cursor='' WHERE kind='comment'");
    await consumeCommunityEvent({ db, env });
    const [notifications] = await db.query("SELECT * FROM notification WHERE type='community_feed'");
    expect(notifications).toHaveLength(1);
    expect(notifications[0].user_id).toBe(A.id);
    expect(notifications[0].browser_push_pending).toBe(0);
    await run(withdrawPost, A, input({ postId: p.publicId, expectedRevision: p.revision }));
    expect((await db.query(`SELECT * FROM notification WHERE ${feedNotificationVisibleSql(true)}`))[0]).toHaveLength(0);
  });
  it('like preference migration is idempotent and schema checks detect its absence', async () => {
    await profileOptions({ user: A, db, env });
    await db.query(
      'INSERT INTO community_profile_options(user_id,interests,featured_posts,like_notifications_enabled) VALUES (?,JSON_ARRAY(),JSON_ARRAY(),0)',
      [A.id],
    );
    await ensureCommunityFeedSchema(db);
    expect((await profileOptions({ user: A, db, env })).likeNotificationsEnabled).toBe(false);
    expect(await communityFeedSchemaReady(db)).toBe(true);
    const assertions = await fs.readFile(new URL('../../migrations/schema-assertions.sql', import.meta.url), 'utf8');
    const assertion = assertions
      .split('\n')
      .find((line) => line.includes("'community_profile_options.like_notifications_enabled'"));
    expect(assertion).toBeTruthy();
    expect((await db.query(assertion))[0]).toEqual([]);
    await db.query('ALTER TABLE community_profile_options DROP COLUMN like_notifications_enabled');
    expect((await db.query(assertion))[0]).toHaveLength(1);
    expect(await communityFeedSchemaReady(db)).toBe(false);
    await ensureCommunityFeedSchema(db);
    expect(await communityFeedSchemaReady(db)).toBe(true);
  });
  it('likes notify authors only, merge distinct actors and never re-notify on unlike/re-like or retries', async () => {
    const p = await published();
    await db.query("UPDATE community_outbox SET status='done'");
    await run(postState, A, input({ postId: p.publicId, liked: true }));
    expect((await db.query("SELECT id FROM community_outbox WHERE status='pending'"))[0]).toHaveLength(0);
    await run(postState, B, input({ postId: p.publicId, liked: true }));
    await consumeCommunityEvent({ db, env });
    await run(postState, B, input({ postId: p.publicId, liked: false }));
    await run(postState, B, input({ postId: p.publicId, liked: true }));
    await db.query("UPDATE community_outbox SET status='pending',recipient_cursor='' WHERE kind='like'");
    await consumeCommunityEvent({ db, env });
    await run(postState, ROOT, input({ postId: p.publicId, liked: true }));
    await consumeCommunityEvent({ db, env });
    const [rows] = await db.query("SELECT * FROM notification WHERE source_type='community_feed_post_like'");
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(A.id);
    expect(rows[0].title).toContain('等 2 人');
    expect(rows[0].browser_push_pending).toBe(0);
    expect(rows[0].link).toBe(`/community/posts/${p.publicId}`);
    expect((await db.query(`SELECT * FROM notification WHERE ${feedNotificationVisibleSql(true)}`))[0]).toHaveLength(1);
    await run(withdrawPost, A, input({ postId: p.publicId, expectedRevision: p.revision }));
    expect((await db.query(`SELECT * FROM notification WHERE ${feedNotificationVisibleSql(true)}`))[0]).toHaveLength(0);
  });
  it('reply likes target the reply author, respect preferences and suppress cancelled likes', async () => {
    const p = await published();
    const comment = await run(createComment, B, input({ postId: p.publicId, body: 'reply' }));
    await db.query("UPDATE community_outbox SET status='done'");
    await run(commentState, A, input({ postId: p.publicId, commentId: comment.publicId, liked: true }));
    await consumeCommunityEvent({ db, env });
    const [rows] = await db.query("SELECT * FROM notification WHERE source_type='community_feed_comment_like'");
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(B.id);
    expect(rows[0].link).toContain(`?comment=${comment.publicId}`);
    expect(
      (
        await db.query(
          `SELECT ${feedNotificationContentSql(true)} AS content FROM notification WHERE ${feedNotificationVisibleSql(true)} AND source_type='community_feed_comment_like'`,
        )
      )[0][0].content,
    ).toBe('reply');
    const pref = await profileOptions({ user: A, db, env });
    expect(pref.likeNotificationsEnabled).toBe(true);
    await run(updateProfileOptions, A, input({ expectedRevision: pref.revision, likeNotificationsEnabled: false }));
    await run(postState, B, input({ postId: p.publicId, liked: true }));
    await consumeCommunityEvent({ db, env });
    expect((await db.query("SELECT * FROM notification WHERE source_type='community_feed_post_like'"))[0]).toHaveLength(
      0,
    );
    await run(commentState, ROOT, input({ postId: p.publicId, commentId: comment.publicId, liked: true }));
    await run(commentState, ROOT, input({ postId: p.publicId, commentId: comment.publicId, liked: false }));
    await consumeCommunityEvent({ db, env });
    expect(
      (await db.query("SELECT title FROM notification WHERE source_type='community_feed_comment_like'"))[0][0].title,
    ).not.toContain('等');
    await run(withdrawComment, B, input({ postId: p.publicId, commentId: comment.publicId, expectedRevision: 1 }));
    expect((await db.query(`SELECT * FROM notification WHERE ${feedNotificationVisibleSql(true)}`))[0]).toHaveLength(0);
  });
  it('like delivery respects global in-app preference and blocks at dispatch', async () => {
    const p = await published();
    await db.query("UPDATE community_outbox SET status='done'");
    await db.query('UPDATE user SET preferences=? WHERE id=?', [JSON.stringify({ notificationsInApp: false }), A.id]);
    await run(postState, B, input({ postId: p.publicId, liked: true }));
    await consumeCommunityEvent({ db, env });
    expect((await db.query("SELECT * FROM notification WHERE source_type='community_feed_post_like'"))[0]).toHaveLength(
      0,
    );
    await db.query("UPDATE user SET preferences='{}' WHERE id=?", [A.id]);
    await run(postState, ROOT, input({ postId: p.publicId, liked: true }));
    await db.query('INSERT INTO community_chat_blocks(id,user_id,blocked_user_id) VALUES (?,?,?)', [
      randomUUID(),
      A.id,
      ROOT.id,
    ]);
    await consumeCommunityEvent({ db, env });
    expect((await db.query("SELECT * FROM notification WHERE source_type='community_feed_post_like'"))[0]).toHaveLength(
      0,
    );
  });
  it('report, disposition and appeal remain available when feed is disabled', async () => {
    const p = await published();
    await run(reportContent, B, input({ postId: p.publicId, reason: 'privacy', detail: '请核查' }));
    const action = await run(
      moderatePost,
      ROOT,
      input({ postId: p.publicId, expectedRevision: p.revision, action: 'remove', reason: '需要修改' }),
    );
    const a = await appeal({ user: A, input: input({ actionId: action.actionId, body: '请求复核' }), env: {}, db });
    expect(a.status).toBe('pending');
    expect((await results({ user: A, env: {}, db })).items.some((x) => x.publicId === action.actionId)).toBe(true);
  });
  it('disabled owners are not visible and cannot write through an old session', async () => {
    await published();
    await db.query("UPDATE user SET del_flag='1' WHERE id=?", [A.id]);
    expect((await listPosts({ user: B, env, db })).items).toEqual([]);
    await expect(run(submitPost, A, postInput())).rejects.toMatchObject({ code: 'COMMUNITY_ACCOUNT_UNAVAILABLE' });
  });
  it('legacy profile switches do not close a home; private notification preferences remain editable after feature closure', async () => {
    await published();
    const options = await profileOptions({ user: A, env, db });
    expect(options.userPublicId).toBe((await identity(db, A.id)).userPublicId);
    await updateProfileOptions({
      user: A,
      env: {},
      db,
      input: input({
        expectedRevision: options.revision,
        enabled: false,
        interests: [],
        featuredPosts: [],
        commentNotificationsEnabled: false,
      }),
    });
    expect((await profileOptions({ user: A, env: {}, db })).enabled).toBe(true);
    expect((await profileOptions({ user: A, env: {}, db })).commentNotificationsEnabled).toBe(false);
  });
  it('omits deleted comments before pagination and retains surviving replies', async () => {
    const p = await published(ROOT);
    const root = await run(createComment, A, input({ postId: p.publicId, body: 'root' }));
    const child = await run(createComment, B, input({ postId: p.publicId, replyTo: root.publicId, body: 'reply' }));
    const withdraw = async (user, comment) => {
      const [[row]] = await db.query('SELECT row_revision FROM community_comments WHERE public_id=?', [
        comment.publicId,
      ]);
      return run(
        withdrawComment,
        user,
        input({ postId: p.publicId, commentId: comment.publicId, expectedRevision: Number(row.row_revision) }),
      );
    };
    await withdraw(A, root);
    expect((await run(listComments, B, { postId: p.publicId })).items).toHaveLength(1);
    expect(
      (await run(listComments, B, { postId: p.publicId, root: root.publicId })).items.map((c) => c.publicId),
    ).toEqual([child.publicId]);
    await withdraw(B, child);
    expect((await run(listComments, B, { postId: p.publicId, root: root.publicId })).items).toHaveLength(0);
    const survivor = await run(createComment, A, input({ postId: p.publicId, body: 'visible' }));
    const page = await run(listComments, B, { postId: p.publicId, limit: 1 });
    expect(page.items.map((c) => c.publicId)).toEqual([survivor.publicId]);
    expect(page.nextCursor).toBeNull();
    await withdraw(A, survivor);
    expect((await run(listComments, B, { postId: p.publicId })).items).toHaveLength(0);
  });
  it('blocked and permanently deleted root authors retain anonymous thread placeholders', async () => {
    const p = await published(ROOT);
    const c = await run(createComment, A, input({ postId: p.publicId, body: 'root' }));
    await run(createComment, B, input({ postId: p.publicId, replyTo: c.publicId, body: 'valid reply' }));
    const identityRow = await identity(db, A.id);
    await run(relation, B, input({ userPublicId: identityRow.userPublicId, action: 'block', enabled: true }));
    let roots = await run(listComments, B, { postId: p.publicId });
    expect(roots.items[0].author).toBeNull();
    expect(roots.items[0].body).toBe('');
    expect(roots.items[0].replyCount).toBe(1);
    await db.query('DELETE FROM user WHERE id=?', [A.id]);
    roots = await run(listComments, B, { postId: p.publicId });
    expect(roots.items).toHaveLength(1);
    expect((await run(listComments, B, { postId: p.publicId, root: c.publicId })).items).toHaveLength(1);
  });
  it('subscription does not notify on post edits; reply + mention + subscription deduplicate', async () => {
    const p = await published();
    const bid = (await identity(db, B.id)).userPublicId;
    await run(postState, B, input({ postId: p.publicId, subscription: 'enabled' }));
    await db.query("UPDATE community_outbox SET status='done'");
    const edit = await run(
      submitPost,
      A,
      postInput({ postId: p.publicId, expectedRevision: p.revision, body: 'updated' }),
    );
    await run(
      moderatePost,
      ROOT,
      input({ postId: p.publicId, expectedRevision: edit.revision, action: 'approve', reason: 'ok' }),
    );
    while (await consumeCommunityEvent({ db, env })) {}
    expect((await db.query('SELECT id FROM notification WHERE user_id=?', [B.id]))[0]).toHaveLength(0);
    const c = await run(createComment, B, input({ postId: p.publicId, body: 'thread' }));
    await run(
      createComment,
      A,
      input({ postId: p.publicId, replyTo: c.publicId, body: 'reply and mention', mentions: [bid] }),
    );
    while (await consumeCommunityEvent({ db, env })) {}
    const [rows] = await db.query('SELECT meta FROM notification WHERE user_id=?', [B.id]);
    expect(rows).toHaveLength(1);
    expect(typeof rows[0].meta === 'string' ? JSON.parse(rows[0].meta).kind : rows[0].meta.kind).toBe('reply');
  });
  it('expired worker leases recover once and blocks before dispatch suppress notifications', async () => {
    const p = await published();
    await db.query("UPDATE community_outbox SET status='done'");
    await run(createComment, B, input({ postId: p.publicId, body: 'queued' }));
    await db.query(
      "UPDATE community_outbox SET status='processing',lease_until=DATE_SUB(NOW(6),INTERVAL 1 MINUTE) WHERE kind='comment'",
    );
    await run(relation, B, input({ userPublicId: p.author.userPublicId, action: 'block', enabled: true }));
    await consumeCommunityEvent({ db, env });
    expect((await db.query('SELECT * FROM notification'))[0]).toHaveLength(0);
    expect((await db.query("SELECT status FROM community_outbox WHERE kind='comment'"))[0][0].status).toBe('done');
  });
  it('schema gate detects missing unique keys without modifying the database', async () => {
    await db.query('ALTER TABLE community_posts DROP INDEX uk_public');
    expect(await communityFeedSchemaReady(db)).toBe(false);
    await db.query('ALTER TABLE community_posts ADD UNIQUE KEY uk_public(public_id)');
    expect(await communityFeedSchemaReady(db)).toBe(true);
  });
  it('multi-page feed has no duplicates and the latest-feed index supports the range', async () => {
    const seed = await published(ROOT);
    const [[row]] = await db.query('SELECT * FROM community_posts WHERE public_id=?', [seed.publicId]);
    for (let n = 0; n < 65; n++)
      await db.query(
        "INSERT INTO community_posts(public_id,author_id,status,published_revision_id,published_at) VALUES(?,'root','published',?,DATE_SUB(NOW(6),INTERVAL ? MINUTE))",
        [randomUUID(), row.published_revision_id, n + 1],
      );
    const ids = [];
    let before;
    do {
      const page = await listPosts({ user: B, input: { limit: 15, ...(before ? { before } : {}) }, env, db });
      ids.push(...page.items.map((x) => x.publicId));
      before = page.nextCursor;
    } while (before);
    expect(ids).toHaveLength(66);
    expect(new Set(ids).size).toBe(66);
    const [plan] = await db.query(
      "EXPLAIN SELECT id FROM community_posts WHERE status='published' ORDER BY published_at DESC,id DESC LIMIT 20",
    );
    expect(plan.some((row) => row.key === 'idx_feed')).toBe(true);
  });
  it('pagination preserves microseconds when posts share one millisecond', async () => {
    const seed = await published(ROOT);
    const [[p]] = await db.query('SELECT published_revision_id FROM community_posts WHERE public_id=?', [
      seed.publicId,
    ]);
    for (let i = 1; i <= 5; i++)
      await db.query(
        "INSERT INTO community_posts(public_id,author_id,status,published_revision_id,published_at) VALUES(?,'root','published',?,?)",
        [randomUUID(), p.published_revision_id, `2025-01-01 00:00:00.00000${i}`],
      );
    const all = [];
    let before;
    do {
      const page = await listPosts({ user: B, input: { limit: 2, ...(before ? { before } : {}) }, env, db });
      all.push(...page.items.map((x) => x.publicId));
      before = page.nextCursor;
    } while (before);
    expect(new Set(all).size).toBe(6);
  });
  it('pins public posts across pages without changing chronology, visibility or review revisions', async () => {
    const oldest = await published(A);
    const older = await published(ROOT);
    const latest = await published(ROOT);
    const assign = (post, pinned, user = ROOT) => run(setPostPinned, user, input({ postId: post.publicId, pinned }));
    await expect(assign(oldest, true, A)).rejects.toMatchObject({ code: 'COMMUNITY_ACCESS_DENIED' });
    const pending = await run(submitPost, A, postInput());
    await expect(assign(pending, true)).rejects.toMatchObject({ code: 'COMMUNITY_CONTENT_UNAVAILABLE' });
    await assign(oldest, true);
    await assign(oldest, true);
    await assign(older, true);
    expect(await postDetail({ user: B, id: oldest.publicId, env, db })).toMatchObject({
      pinned: true, revision: oldest.revision, publishedAt: oldest.publishedAt,
    });
    const first = await listPosts({ user: B, input: { limit: 1 }, env, db });
    expect(first.items.map((item) => item.publicId)).toEqual([older.publicId]);
    expect(first.latest.publicId).toBe(latest.publicId);
    const second = await listPosts({ user: B, input: { limit: 1, before: first.nextCursor }, env, db });
    expect(second.items.map((item) => item.publicId)).toEqual([oldest.publicId]);
    await assign(oldest, false);
    const third = await listPosts({ user: B, input: { limit: 1, before: second.nextCursor }, env, db });
    expect(third.items.map((item) => item.publicId)).toEqual([latest.publicId]);
    for (const filter of [{ order: 'recent' }, { topic: 'help' }, { q: '怎样' }]) {
      const page = await listPosts({ user: B, input: { ...filter, limit: 1 }, env, db });
      expect(page.items[0].publicId).toBe(latest.publicId);
    }
    await run(postState, B, input({ postId: older.publicId, hidden: true }));
    expect((await listPosts({ user: B, env, db })).items.map((item) => item.publicId)).toEqual([latest.publicId, oldest.publicId]);
    const [actions] = await db.query("SELECT action FROM community_moderation_actions WHERE action IN ('pin','unpin') ORDER BY id");
    expect(actions.map((row) => row.action)).toEqual(['pin', 'pin', 'unpin']);
    expect((await results({ user: A, env, db })).items.map((action) => action.action)).toEqual(['approve']);
    const removed = await run(moderatePost, ROOT, input({ postId: older.publicId, expectedRevision: older.revision, action: 'remove', reason: '验收' }));
    await run(moderatePost, ROOT, input({ postId: older.publicId, expectedRevision: removed.revision, action: 'restore', reason: '验收' }));
    expect((await postDetail({ user: ROOT, id: older.publicId, env, db })).pinned).toBe(false);
  });
  it('report dismissal is audited and cannot be applied twice', async () => {
    const p = await published();
    const report = await run(reportContent, B, input({ postId: p.publicId, reason: 'other' }));
    await run(dismissReport, ROOT, input({ reportId: report.publicId, reason: '无需处置' }));
    await expect(run(dismissReport, ROOT, input({ reportId: report.publicId, reason: '重复' }))).rejects.toMatchObject({
      code: 'COMMUNITY_REVISION_CONFLICT',
    });
    expect((await results({ user: B, env: {}, db })).items[0].action).toBe('report_dismissed');
  });

  it('mark-all uses a stable snapshot across pages and excludes a later committed row even with an older timestamp', async () => {
    for (let n = 0; n < 270; n++)
      await db.query(
        "INSERT INTO notification(id,user_id,type,is_read,create_time) VALUES(?,'a','system',0,'2020-01-01')",
        [randomUUID()],
      );
    const late = randomUUID();
    let injected = false;
    const wrapped = {
      getConnection: async () => {
        const c = await db.getConnection();
        return {
          query: async (sql, params) => {
            const result = await c.query(sql, params);
            if (sql.startsWith('SELECT id FROM notification') && !injected) {
              injected = true;
              await db.query(
                "INSERT INTO notification(id,user_id,type,is_read,create_time) VALUES(?,'a','system',0,'2019-01-01')",
                [late],
              );
            }
            return result;
          },
          commit: () => c.commit(),
          rollback: () => c.rollback(),
          release: () => c.release(),
        };
      },
    };
    expect(await markNotificationSnapshotRead(wrapped, ['user_id=?', 'is_read=0', "type='system'"], [A.id])).toBe(270);
    expect((await db.query('SELECT is_read FROM notification WHERE id=?', [late]))[0][0].is_read).toBe(0);
  });
  it('permanent deletion clears authored text and private relationships without deleting other members replies', async () => {
    const p = await published(ROOT);
    const c = await run(createComment, A, input({ postId: p.publicId, body: 'personal text' }));
    await run(createComment, B, input({ postId: p.publicId, replyTo: c.publicId, body: 'other member text' }));
    const authored = await published(A);
    await run(setPostPinned, ROOT, input({ postId: authored.publicId, pinned: true }));
    await purgeCommunityFeedData(db, new Set(COMMUNITY_FEED_TABLES), A.id);
    const [[post]] = await db.query('SELECT status,pinned FROM community_posts WHERE public_id=?', [authored.publicId]);
    expect(post).toMatchObject({ status: 'withdrawn', pinned: 0 });
    expect((await db.query('SELECT body FROM community_comments WHERE author_id=?', [A.id]))[0][0].body).toBe('');
    expect((await db.query('SELECT body FROM community_comments WHERE author_id=?', [B.id]))[0][0].body).toBe(
      'other member text',
    );
    expect(
      (
        await db.query(
          'SELECT r.body FROM community_post_revisions r JOIN community_posts p ON p.id=r.post_id WHERE p.author_id=?',
          [A.id],
        )
      )[0].every((row) => row.body === ''),
    ).toBe(true);
  });
  it('a lost commit response remains recoverable with the same request', async () => {
    const body = postInput();
    let firstCommit = true;
    const wrapped = {
      getConnection: async () => {
        const c = await db.getConnection();
        return {
          query: (...args) => c.query(...args),
          beginTransaction: () => c.beginTransaction(),
          commit: async () => {
            await c.commit();
            if (firstCommit) {
              firstCommit = false;
              throw new Error('lost response');
            }
          },
          rollback: () => c.rollback(),
          release: () => c.release(),
        };
      },
    };
    await expect(submitPost({ user: A, input: body, env, db: wrapped })).rejects.toMatchObject({
      code: 'COMMUNITY_RESULT_UNKNOWN',
    });
    const result = await run(submitPost, A, body);
    expect(result.publicId).toBeTruthy();
    expect(
      (await db.query('SELECT COUNT(*) AS total FROM community_posts WHERE author_id=?', [A.id]))[0][0].total,
    ).toBe(1);
  });
  it('community identities remain discoverable after withdrawing their comments', async () => {
    const p = await published(A);
    const c = await run(createComment, B, input({ postId: p.publicId, body: 'public contribution' }));
    expect((await members({ user: A, input: { q: '测试成员b' }, env, db })).items).toHaveLength(1);
    await run(withdrawComment, B, input({ postId: p.publicId, commentId: c.publicId, expectedRevision: 1 }));
    expect((await members({ user: A, input: { q: '测试成员b' }, env, db })).items).toHaveLength(1);
  });
  it('validates upload bytes, reuses receipts and cleans abandoned objects', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6Ff8AAAAASUVORK5CYII=',
      'base64',
    );
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'community-image-test-'));
    const putObject = vi.fn().mockResolvedValue({});
    const upload = async (id, bytes = png, mimetype = 'image/png') => {
      const filePath = path.join(temp, randomUUID());
      await fs.writeFile(filePath, bytes);
      try {
        return await uploadImage({
          db,
          env,
          user: A,
          input: { requestId: id },
          file: { path: filePath, size: bytes.length, mimetype },
          putObject,
        });
      } finally {
        await expect(fs.stat(filePath)).rejects.toMatchObject({ code: 'ENOENT' });
      }
    };
    try {
      const id = randomUUID();
      const first = await upload(id);
      expect(first).toMatchObject({ publicId: id, width: 1, height: 1 });
      expect(await upload(id)).toEqual(first);
      expect(putObject).toHaveBeenCalledTimes(1);
      await expect(upload(randomUUID(), Buffer.from('fake png'))).rejects.toMatchObject({
        code: 'COMMUNITY_IMAGE_INVALID',
      });
      await expect(upload(randomUUID(), png, 'image/jpeg')).rejects.toMatchObject({ code: 'COMMUNITY_IMAGE_INVALID' });
      await expect(readImage({ db, env, user: B, id })).rejects.toMatchObject({ status: 404 });
      await discardImage({ db, env, user: B, id });
      expect((await db.query('SELECT status FROM community_post_images WHERE public_id=?', [id]))[0][0].status).toBe(
        'ready',
      );
      await discardImage({ db, env, user: A, id });
      // Removed uploads must release quota even before the storage cleanup worker runs.
      for (let n = 0; n < 25; n++) {
        const discarded = await upload(randomUUID());
        await discardImage({ db, env, user: A, id: discarded.publicId });
      }
      const deleteObject = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({});
      await expect(cleanupImages({ db, deleteObject })).rejects.toThrow('offline');
      await cleanupImages({ db, deleteObject });
      expect((await db.query('SELECT * FROM community_post_images WHERE public_id=?', [id]))[0]).toEqual([]);
      expect(deleteObject).toHaveBeenCalledTimes(27);
    } finally {
      await fs.rm(temp, { recursive: true, force: true });
    }
  });
  it('uploads one file, serves it for both current and legacy URLs, and preserves legacy cleanup', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6Ff8AAAAASUVORK5CYII=',
      'base64',
    );
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'community-single-image-'));
    const objects = new Map();
    const putObject = vi.fn(async (key, file) => objects.set(key, await fs.readFile(file)));
    async function upload(id, extra = {}) {
      const file = path.join(temp, randomUUID());
      await fs.writeFile(file, png);
      return uploadImage({
        user: A,
        input: input({ requestId: id }),
        file: { path: file, size: png.length, mimetype: 'image/png' },
        db,
        env,
        putObject,
        ...extra,
      });
    }
    try {
      const id = randomUUID();
      const image = await upload(id);
      expect(await upload(id)).toEqual(image);
      expect(putObject).toHaveBeenCalledTimes(1);
      expect(objects.size).toBe(1);
      expect(image.preview).toBeUndefined();
      const sign = ({ objectKey }) => ({ url: objectKey });
      const original = await readImage({ user: A, id, db, env, sign });
      expect(objects.get(original.object_key)).toEqual(png);
      // Stored derivatives from the retired version remain private and recoverable by cleanup.
      const legacyKey = 'community-feed/previews/' + id + '/v1.webp';
      await db.query(
        'UPDATE community_post_images SET preview_object_key=?,preview_file_size=100,preview_width=1,preview_height=1 WHERE public_id=?',
        [legacyKey, id],
      );
      expect((await readImage({ user: A, id, input: { variant: 'preview' }, db, env, sign })).object_key).toBe(
        original.object_key,
      );
      const post = await run(submitPost, A, postInput({ images: [id] }));
      const query = { postId: post.publicId, revision: 1, variant: 'preview' };
      await expect(readImage({ user: B, id, input: query, db, env, sign })).rejects.toMatchObject({ status: 404 });
      await run(
        moderatePost,
        ROOT,
        input({ postId: post.publicId, expectedRevision: post.revision, action: 'approve', reason: '符合规则' }),
      );
      expect((await postDetail({ user: B, id: post.publicId, db, env })).images[0].preview).toBeUndefined();
      expect((await readImage({ user: B, id, input: query, db, env, sign })).object_key).toBe(original.object_key);
      const current = await postDetail({ user: A, id: post.publicId, db, env });
      await run(withdrawPost, A, input({ postId: post.publicId, expectedRevision: current.revision }));
      for (const variant of ['original', 'preview'])
        await expect(readImage({ user: B, id, input: { ...query, variant }, db, env, sign })).rejects.toMatchObject({
          status: 404,
        });
      const failedId = randomUUID();
      await expect(
        upload(failedId, {
          putObject: async () => {
            throw new Error('uncertain storage response');
          },
        }),
      ).rejects.toThrow('uncertain storage response');
      const [[failed]] = await db.query('SELECT * FROM community_post_images WHERE public_id=?', [failedId]);
      expect(failed.status).toBe('delete_pending');
      expect(failed.preview_object_key).toBeNull();
      const remove = vi.fn().mockResolvedValue({});
      await cleanupImages({ db, deleteObject: remove });
      expect(remove).toHaveBeenCalledWith(failed.object_key);
      const legacyId = randomUUID();
      await upload(legacyId);
      await db.query(
        "UPDATE community_post_images SET preview_object_key=?,status='delete_pending' WHERE public_id=?",
        [legacyKey + '-old', legacyId],
      );
      remove.mockRejectedValueOnce(new Error('offline'));
      await expect(cleanupImages({ db, deleteObject: remove })).rejects.toThrow('offline');
      expect((await db.query('SELECT * FROM community_post_images WHERE public_id=?', [legacyId]))[0]).toHaveLength(1);
      await cleanupImages({ db, deleteObject: remove });
      expect(remove).toHaveBeenCalledWith(legacyKey + '-old');
      expect((await db.query('SELECT * FROM community_post_images WHERE public_id=?', [legacyId]))[0]).toHaveLength(0);
    } finally {
      await fs.rm(temp, { recursive: true, force: true });
    }
  });
  it('keeps single-image uploads available without retired derivative columns', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6Ff8AAAAASUVORK5CYII=',
      'base64',
    );
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'community-single-image-compat-'));
    try {
      await db.query('ALTER TABLE community_post_images DROP COLUMN preview_width');
      expect(await imagesReady(db)).toBe(true);
      const file = path.join(temp, randomUUID());
      await fs.writeFile(file, png);
      const image = await uploadImage({
        user: A,
        input: input(),
        file: { path: file, size: png.length, mimetype: 'image/png' },
        db,
        env,
        putObject: async () => {},
      });
      expect(image.preview).toBeUndefined();
      expect(
        (
          await readImage({
            user: A,
            id: image.publicId,
            input: { variant: 'preview' },
            db,
            env,
            sign: ({ objectKey }) => ({ url: objectKey }),
          })
        ).content_type,
      ).toBe('image/png');
    } finally {
      await ensureCommunityFeedSchema(db);
      await fs.rm(temp, { recursive: true, force: true });
    }
  });
  it('missing image index disables images without disabling the text feed', async () => {
    await db.query('ALTER TABLE community_revision_images DROP INDEX uk_order');
    try {
      expect(await imagesReady(db)).toBe(false);
      expect(await communityFeedSchemaReady(db)).toBe(true);
      await published(ROOT);
    } finally {
      await db.query('ALTER TABLE community_revision_images ADD UNIQUE KEY uk_order(revision_id,sort_order)');
    }
  });
  it('keeps inline image revisions private and blocks destructive edits by legacy clients', async () => {
    const id = randomUUID();
    await db.query(
      "INSERT INTO community_post_images (public_id,owner_id,object_key,content_type,content_hash,file_size,width,height,status) VALUES (?,'a',?,'image/png',?,100,1,1,'ready')",
      [id, id, 'a'.repeat(64)],
    );
    const body = `说明\n\n![截图](community-image:${id})\n\n后续文字`;
    const post = await run(submitPost, A, postInput({ body, images: [id], contentVersion: 2 }));
    await expect(
      readImage({ user: B, id, input: { postId: post.publicId, revision: 1 }, db, env }),
    ).rejects.toMatchObject({ status: 404 });
    await run(
      moderatePost,
      ROOT,
      input({ postId: post.publicId, expectedRevision: post.revision, action: 'approve', reason: 'approved' }),
    );
    const live = await postDetail({ user: B, id: post.publicId, db, env });
    expect(live.body).toBe(body);
    await expect(
      run(
        submitPost,
        A,
        postInput({
          postId: post.publicId,
          expectedRevision: live.revision,
          body: '旧编辑器过滤后的文字',
          images: [id],
        }),
      ),
    ).rejects.toMatchObject({ code: 'COMMUNITY_CLIENT_UPDATE_REQUIRED' });
    const edit = await run(
      submitPost,
      A,
      postInput({ postId: post.publicId, expectedRevision: live.revision, body: '新版纯文字', contentVersion: 2 }),
    );
    expect((await postDetail({ user: B, id: post.publicId, db, env })).body).toBe(body);
    await run(
      moderatePost,
      ROOT,
      input({ postId: post.publicId, expectedRevision: edit.revision, action: 'approve', reason: 'approved' }),
    );
    expect((await postDetail({ user: B, id: post.publicId, db, env })).images).toEqual([]);
  });
  it('images stay on their reviewed revision and obey post visibility', async () => {
    const seedImage = async (owner) => {
      const id = randomUUID();
      await db.query(
        "INSERT INTO community_post_images (public_id,owner_id,object_key,content_type,content_hash,file_size,width,height,status) VALUES (?,?,?,'image/png',?,100,1,1,'ready')",
        [id, owner, id, 'a'.repeat(64)],
      );
      return id;
    };
    const image1 = await seedImage('a'),
      image2 = await seedImage('a'),
      foreign = await seedImage('b');
    await expect(run(submitPost, A, postInput({ images: [foreign] }))).rejects.toMatchObject({
      code: 'COMMUNITY_IMAGE_UNAVAILABLE',
    });
    const p = await run(submitPost, A, postInput({ images: [image1] }));
    const read = (user, id, revision) =>
      readImage({ user, id, input: { postId: p.publicId, revision }, db, env, sign: () => ({ url: 'test' }) });
    await expect(read(B, image1, 1)).rejects.toMatchObject({ status: 404 });
    expect((await read(ROOT, image1, 1)).public_id).toBe(image1);
    await run(
      moderatePost,
      ROOT,
      input({ postId: p.publicId, expectedRevision: p.revision, action: 'approve', reason: 'approved' }),
    );
    const live = await postDetail({ user: B, id: p.publicId, db, env });
    expect(live.images.map((i) => i.publicId)).toEqual([image1]);
    expect((await read(B, image1, 1)).public_id).toBe(image1);
    const edit = await run(
      submitPost,
      A,
      postInput({ postId: p.publicId, expectedRevision: live.revision, images: [image2] }),
    );
    expect((await postDetail({ user: B, id: p.publicId, db, env })).images.map((i) => i.publicId)).toEqual([image1]);
    await expect(read(B, image2, edit.revision)).rejects.toMatchObject({ status: 404 });
    await run(
      moderatePost,
      ROOT,
      input({ postId: p.publicId, expectedRevision: edit.revision, action: 'approve', reason: 'approved' }),
    );
    await expect(read(B, image1, 1)).rejects.toMatchObject({ status: 404 });
    const updated = await postDetail({ user: B, id: p.publicId, db, env });
    expect(updated.images.map((i) => i.publicId)).toEqual([image2]);
    await run(withdrawPost, A, input({ postId: p.publicId, expectedRevision: updated.revision }));
    await expect(read(B, image2, edit.revision)).rejects.toMatchObject({ status: 404 });
  });
  it('snapshots are owned, immutable and bound to a specific reviewed post revision', async () => {
    await db.query(
      "INSERT INTO note(id,create_by,title,content,type) VALUES('n','a','Original','<p>Original text</p>','html')",
    );
    await expect(run(prepareResource, B, input({ type: 'note', id: 'n' }))).rejects.toMatchObject({
      code: 'COMMUNITY_RESOURCE_UNAVAILABLE',
    });
    const snap = await run(prepareResource, A, input({ type: 'note', id: 'n' }));
    expect(snap).not.toHaveProperty('body');
    expect(snap).not.toHaveProperty('owner_id');
    const read = (user, extra = {}) => readResource({ user, id: snap.publicId, input: extra, db, env });
    await expect(read(B)).rejects.toMatchObject({ code: 'COMMUNITY_RESOURCE_UNAVAILABLE' });
    await db.query("UPDATE note SET title='Changed',content='Changed text',del_flag=1 WHERE id='n'");
    expect((await read(A)).body).toBe('Original text');
    const p = await run(submitPost, A, postInput({ resources: [snap.publicId] }));
    await expect(read(B, { postId: p.publicId, revision: 1 })).rejects.toMatchObject({
      code: 'COMMUNITY_CONTENT_UNAVAILABLE',
    });
    await run(
      moderatePost,
      ROOT,
      input({ postId: p.publicId, expectedRevision: p.revision, action: 'approve', reason: 'OK' }),
    );
    const live = await postDetail({ user: B, id: p.publicId, db, env });
    expect(live.resources[0].title).toBe('Original');
    expect((await read(B, live.resources[0])).body).toBe('Original text');
    await expect(run(submitPost, B, postInput({ resources: [snap.publicId] }))).rejects.toMatchObject({
      code: 'COMMUNITY_RESOURCE_UNAVAILABLE',
    });
    await expect(run(submitPost, A, postInput({ resources: [snap.publicId] }))).rejects.toMatchObject({
      code: 'COMMUNITY_RESOURCE_UNAVAILABLE',
    });
    await discardResource({ user: A, id: snap.publicId, db, env });
    expect((await read(B, live.resources[0])).body).toBe('Original text');
    const edit = await run(
      submitPost,
      A,
      postInput({ postId: p.publicId, expectedRevision: live.revision, resources: [] }),
    );
    expect((await postDetail({ user: B, id: p.publicId, db, env })).resources).toHaveLength(1);
    await run(
      moderatePost,
      ROOT,
      input({ postId: p.publicId, expectedRevision: edit.revision, action: 'approve', reason: 'OK' }),
    );
    await expect(read(B, live.resources[0])).rejects.toMatchObject({ code: 'COMMUNITY_RESOURCE_UNAVAILABLE' });
    expect((await postDetail({ user: B, id: p.publicId, db, env })).resources).toEqual([]);
  });
  it('bookmark snapshot reads respect blocks, withdrawal and community availability', async () => {
    await db.query("INSERT INTO bookmark(id,user_id,name,url) VALUES('b1','a','Docs','https://example.com/')");
    const snap = await run(prepareResource, A, input({ type: 'bookmark', id: 'b1' }));
    const p = await run(submitPost, A, postInput({ resources: [snap.publicId] }));
    await run(
      moderatePost,
      ROOT,
      input({ postId: p.publicId, expectedRevision: p.revision, action: 'approve', reason: 'OK' }),
    );
    const live = await postDetail({ user: B, id: p.publicId, db, env });
    const read = () => readResource({ user: B, id: snap.publicId, input: live.resources[0], db, env });
    await db.query("DELETE FROM bookmark WHERE id='b1'");
    expect((await read()).url).toBe('https://example.com/');
    await db.query("INSERT INTO community_chat_blocks(id,user_id,blocked_user_id) VALUES(UUID(),'b','a')");
    await expect(read()).rejects.toMatchObject({ code: 'COMMUNITY_CONTENT_UNAVAILABLE' });
    await db.query('DELETE FROM community_chat_blocks');
    await expect(
      readResource({
        user: B,
        id: snap.publicId,
        input: live.resources[0],
        db,
        env: { ...env, COMMUNITY_FEED_ENABLED: 'false' },
      }),
    ).rejects.toMatchObject({ code: 'COMMUNITY_CLOSED' });
    await run(withdrawPost, A, input({ postId: p.publicId, expectedRevision: live.revision }));
    await expect(read()).rejects.toMatchObject({ code: 'COMMUNITY_CONTENT_UNAVAILABLE' });
  });
  it('references approved material only, follows approved updates and hides withdrawn content', async () => {
    const { publicId: postId } = await published(A);
    const opts = { db, env: { ...env, PUBLIC_RESOURCES_ENABLED: 'true' } };
    await db.query("INSERT INTO note(id,create_by,title,content,type) VALUES('n','a','Private','<img src=\"private\">','html')");
    await db.query("INSERT INTO bookmark(id,user_id,name,url) VALUES('b','a','Private','https://example.com/')");
    const [{ insertId: pub }] = await db.query(
      "INSERT INTO public_resource_publications(public_id,owner_id,kind,source_id,published_at) VALUES(UUID(),'a','note','n',NOW())",
    );
    async function approve(n) {
      const [revision] = await db.query(
        "INSERT INTO public_resource_revisions(publication_id,revision,title,body,url,description,fingerprint,status) VALUES(?,?,?,'Approved body','','',?,'approved')",
        [pub,n,'Approved '+n,String(n).repeat(64)],
      );
      await db.query('UPDATE public_resource_publications SET published_revision_id=? WHERE id=?',[revision.insertId,pub]);
    }
    await approve(1);
    const pick = () => prepareResource({...opts,user:A,input:input({type:'note',id:'n'})});
    const attach = (...resources) => createComment({...opts,user:A,input:input({postId,resources})});
    const list = () => listComments({...opts,user:B,input:{postId}});
    const preview = await pick();
    expect(preview).toMatchObject({mode:'public',title:'Approved 1'});
    expect(await eligibleResources({...opts,user:A,input:{items:JSON.stringify([{type:'note',id:'n'}])}})).toEqual({keys:['note:n']});
    expect((await db.query('SELECT title,body,url FROM community_resource_snapshots'))[0]).toEqual([{title:'',body:'',url:''}]);
    const comment = await attach(preview.publicId);
    expect(comment.status).toBe('published');
    const read = () => readResource({...opts,user:B,id:preview.publicId,input:{postId,commentId:comment.publicId}});
    expect(await read()).toMatchObject({mode:'public',body:'Approved body',title:'Approved 1'});
    const copy = await run(prepareResource,A,input({type:'bookmark',id:'b'}));
    expect((await attach((await pick()).publicId,copy.publicId)).status).toBe('pending_review');
    const stale = await pick();
    await approve(2);
    await expect(attach(stale.publicId)).rejects.toMatchObject({status:409});
    expect((await read()).title).toBe('Approved 2');
    expect((await list()).items).toMatchObject([{resources:[{title:'Approved 2'}]}]);
    await db.query('UPDATE public_resource_publications SET removed=1 WHERE id=?',[pub]);
    await expect(pick()).rejects.toMatchObject({status:404});
    await db.query('UPDATE public_resource_publications SET removed=0,withdrawn=1 WHERE id=?',[pub]);
    expect((await list()).items[0].resources).toMatchObject([{unavailable:true,title:''}]);
    await expect(read()).rejects.toMatchObject({status:404});
  });
  it('binds approved bookmarks to reviewed posts without publishing the private edits', async () => {
    const opts = { db, env: { ...env, PUBLIC_RESOURCES_ENABLED: 'true' } };
    await published(A);
    await db.query("INSERT INTO bookmark(id,user_id,name,url) VALUES('ref','a','Private','https://private.example/')");
    const [pub] = await db.query(
      "INSERT INTO public_resource_publications(public_id,owner_id,kind,source_id,published_at) VALUES(UUID(),'a','bookmark','ref',NOW())",
    );
    const [approved] = await db.query(
      "INSERT INTO public_resource_revisions(publication_id,revision,title,body,url,description,fingerprint,status) VALUES(?,1,'Docs','','https://docs.example/','Read me',?,'approved')",
      [pub.insertId, 'a'.repeat(64)],
    );
    const [pending] = await db.query(
      "INSERT INTO public_resource_revisions(publication_id,revision,title,body,url,description,fingerprint,status) VALUES(?,2,'Pending','','https://pending.example/','Hidden',?,'pending_review')",
      [pub.insertId, 'b'.repeat(64)],
    );
    await db.query('UPDATE public_resource_publications SET published_revision_id=?,pending_revision_id=? WHERE id=?',
      [approved.insertId,pending.insertId,pub.insertId]);
    const pick = (user) => prepareResource({ ...opts,user,input:input({type:'bookmark',id:'ref'}) });
    await expect(pick(B)).rejects.toMatchObject({status:404});
    const link = await pick(A);
    const post = await submitPost({...opts,user:A,input:postInput({resources:[link.publicId]})});
    expect(post.status).toBe('pending_review');
    await run(moderatePost, ROOT, input({postId:post.publicId,expectedRevision:post.revision,action:'approve',reason:'OK'}));
    const detail = await postDetail({...opts,user:B,id:post.publicId});
    expect(detail.resources).toMatchObject([{title:'Docs',mode:'public'}]);
    const read = (user, settings = opts.env) => readResource({db,env:settings,user,id:link.publicId,input:detail.resources[0]});
    expect(await read(B)).toMatchObject({title:'Docs',url:'https://docs.example/',description:'Read me'});
    await expect(read(B,env)).rejects.toMatchObject({status:404});
    await expect(read(null)).rejects.toMatchObject({status:404});
    await db.query("UPDATE bookmark SET del_flag=1 WHERE id='ref'");
    await expect(read(B)).rejects.toMatchObject({status:404});
  });
  it('requires review even for an administrator attaching a private copy', async () => {
    await db.query("INSERT INTO bookmark(id,user_id,name,url) VALUES('b','root','Title','https://example.com/')");
    const copy = await run(prepareResource,ROOT,input({type:'bookmark',id:'b'}));
    expect(copy.mode).toBe('copy');
    const post = await run(submitPost,ROOT,postInput({resources:[copy.publicId]}));
    expect(post.status).toBe('pending_review');
    await expect(postDetail({db,env,user:B,id:post.publicId})).rejects.toMatchObject({status:404});
  });
  it('shares fixed snapshots in comments and replies with comment-scoped visibility', async () => {
    const post = await published(A);
    await db.query("INSERT INTO bookmark(id,user_id,name,url) VALUES('b1','b','Docs','https://example.com/')");
    await db.query("INSERT INTO note(id,create_by,title,content,type) VALUES('n1','b','Guide','<p>Original</p>','html')");
    const bookmark = await run(prepareResource, B, input({ type: 'bookmark', id: 'b1' }));
    const note = await run(prepareResource, B, input({ type: 'note', id: 'n1' }));
    const postId = post.publicId;
    const rootInput = input({ postId, resources: [bookmark.publicId] });
    const comments = (user, root) => listComments({ user, input: { postId, root }, db, env });
    const read = (user, id, commentId, parent = postId) =>
      readResource({ user, id, input: { postId: parent, commentId }, db, env });

    await expect(run(createComment, A, rootInput)).rejects.toMatchObject({ code: 'COMMUNITY_RESOURCE_UNAVAILABLE' });
    await expect(run(createComment, B, input({ postId, resources: [bookmark.publicId, randomUUID()] })))
      .rejects.toMatchObject({ code: 'COMMUNITY_RESOURCE_UNAVAILABLE' });
    expect((await comments(A)).items).toEqual([]);
    await expect(run(createComment, B, input({ postId, resources: [bookmark.publicId, bookmark.publicId.toUpperCase()] })))
      .rejects.toMatchObject({ code: 'COMMUNITY_INVALID_INPUT' });
    await expect(run(createComment, B, input({ postId, resources: Array.from({ length: 4 }, randomUUID) })))
      .rejects.toMatchObject({ code: 'COMMUNITY_INVALID_INPUT' });
    const root = await run(createComment, B, rootInput);
    expect(await run(createComment, B, rootInput)).toEqual(root);
    await expect(run(createComment, B, input({ postId, resources: [bookmark.publicId] })))
      .rejects.toMatchObject({ code: 'COMMUNITY_RESOURCE_UNAVAILABLE' });
    expect(root.status).toBe('pending_review');
    expect((await comments(A)).items).toEqual([]);
    await expect(read(A, bookmark.publicId, root.publicId)).rejects.toMatchObject({ status: 404 });
    await run(moderateComment, ROOT, input({ postId, commentId: root.publicId, expectedRevision: 1, action: 'approve' }));
    const reviewedEnv = { ...env, COMMUNITY_FEED_REVIEW_ALL_WRITES: 'true' };
    const reply = await createComment({
      user: B, db, env: reviewedEnv,
      input: input({ postId, replyTo: root.publicId, body: 'More detail', resources: [note.publicId] }),
    });
    expect((await comments(A)).items[0]).toMatchObject({
      body: '', resources: [{ publicId: bookmark.publicId, postId, commentId: root.publicId }],
    });
    expect((await comments(A, root.publicId)).items).toEqual([]);
    await expect(read(A, note.publicId, reply.publicId)).rejects.toMatchObject({ status: 404 });
    expect((await moderationQueue({ user: ROOT, input: { type: 'comments' }, db, env })).items[0])
      .toMatchObject({ resources: [{ publicId: note.publicId, postId, commentId: reply.publicId }] });
    expect((await read(ROOT, note.publicId, reply.publicId)).body).toBe('Original');
    await run(moderateComment, ROOT, input({ postId, commentId: reply.publicId, expectedRevision: 1, action: 'approve' }));
    await db.query("UPDATE note SET content='<p>Edited</p>' WHERE id='n1'");
    expect((await read(A, note.publicId, reply.publicId)).body).toBe('Original');
    expect((await comments(A, root.publicId)).items[0].resources).toMatchObject([{ publicId: note.publicId }]);
    await db.query("INSERT INTO community_chat_blocks(id,user_id,blocked_user_id) VALUES(UUID(),'a','b')");
    expect((await comments(A)).items[0]).not.toHaveProperty('resources');
    await expect(read(A, note.publicId, reply.publicId)).rejects.toMatchObject({ status: 404 });
    await db.query('DELETE FROM community_chat_blocks');
    await expect(read(A, bookmark.publicId, reply.publicId)).rejects.toMatchObject({ status: 404 });
    await expect(read(A, bookmark.publicId, root.publicId, randomUUID())).rejects.toMatchObject({ status: 404 });
    await run(withdrawComment, B, input({ postId, commentId: root.publicId, expectedRevision: 2 }));
    expect((await comments(A)).items[0]).not.toHaveProperty('resources');
    await expect(read(A, bookmark.publicId, root.publicId)).rejects.toMatchObject({ status: 404 });
    expect((await read(A, note.publicId, reply.publicId)).body).toBe('Original');
    await run(withdrawPost, A, input({ postId, expectedRevision: post.revision }));
    await expect(read(A, note.publicId, reply.publicId)).rejects.toMatchObject({ status: 404 });
    await purgeCommunityFeedData(db, new Set(COMMUNITY_FEED_TABLES), B.id);
    expect((await db.query('SELECT resource_id FROM community_comment_resources'))[0]).toEqual([]);
  });
  it('expired drafts are cleaned up, prepare retries are idempotent and missing optional schema leaves text available', async () => {
    await db.query("INSERT INTO bookmark(id,user_id,name,url) VALUES('b1','a','Docs','https://example.com/')");
    const payload = input({ type: 'bookmark', id: 'b1' });
    const snap = await run(prepareResource, A, payload);
    expect(await run(prepareResource, A, payload)).toEqual(snap);
    await db.query('UPDATE community_resource_snapshots SET created_at=DATE_SUB(NOW(),INTERVAL 25 HOUR)');
    await cleanupResources({ db });
    expect((await db.query('SELECT * FROM community_resource_snapshots'))[0]).toEqual([]);
    await db.query('ALTER TABLE community_revision_resources DROP INDEX uk_order');
    try {
      expect(await resourcesReady(db)).toBe(false);
      expect(await communityFeedSchemaReady(db)).toBe(true);
    } finally {
      await db.query('ALTER TABLE community_revision_resources ADD UNIQUE KEY uk_order(revision_id,sort_order)');
    }
  });
  it.each([POINTS_EARNING_C5_POLICY_VERSION, POINTS_EARNING_C8_POLICY_VERSION])(
    'counts first publication once, uses the approval week and persists adopted answers without self-awards (%s)',
    async (policyVersion) => {
      vi.stubEnv('POINTS_EARNING_C5_ENABLED', 'true');
      vi.stubEnv('POINTS_EARNING_C5_EFFECTIVE_DAY', '20200101');
      vi.stubEnv('POINTS_EARNING_C5_EFFECTIVE_WEEK', '202001');
      const c8 = policyVersion === POINTS_EARNING_C8_POLICY_VERSION;
      vi.stubEnv('POINTS_EARNING_C8_ENABLED', String(c8));
      vi.stubEnv('POINTS_EARNING_C8_EFFECTIVE_DAY', c8 ? '20200101' : '');
      vi.stubEnv('POINTS_EARNING_C8_EFFECTIVE_WEEK', c8 ? '202001' : '');
      const achievementsCatalog = resolveAchievements(policyVersion);
      const draft = await run(submitPost, A, postInput());
      expect(await communityGrowthMetrics(A.id, { db, env })).toEqual({
        communityPostCount: 0,
        communityAnswerCount: 0,
      });
      await run(
        moderatePost,
        ROOT,
        input({ postId: draft.publicId, expectedRevision: draft.revision, action: 'approve', reason: 'ok' }),
      );
      let post = await postDetail({ user: A, id: draft.publicId, env, db });
      await db.query("UPDATE community_posts SET published_at='2026-09-20 23:30:00' WHERE public_id=?", [
        post.publicId,
      ]);
      const edited = await run(
        submitPost,
        A,
        postInput({ postId: post.publicId, expectedRevision: post.revision, body: '更新正文' }),
      );
      await run(
        moderatePost,
        ROOT,
        input({ postId: post.publicId, expectedRevision: edited.revision, action: 'approve', reason: 'ok' }),
      );
      expect((await communityGrowthMetrics(A.id, { db, env })).communityPostCount).toBe(1);
      expect(await communityWeekPosts(A.id, { db, env, calendar: { shiftMinutes: 0 }, weekKey: '202638' })).toBe(1);
      expect(await communityWeekPosts(A.id, { db, env, calendar: { shiftMinutes: 60 }, weekKey: '202639' })).toBe(1);
      expect(await communityWeekPosts(A.id, { db, env, calendar: { shiftMinutes: 0 }, weekKey: '202639' })).toBe(0);
      const self = await run(createComment, A, input({ postId: post.publicId, body: '自己的回答', mentions: [] }));
      const answer = await run(createComment, B, input({ postId: post.publicId, body: '帮助回答', mentions: [] }));
      const resolve = async (resolved, commentId) => {
        const current = await postDetail({ user: A, id: post.publicId, env, db });
        return run(
          resolveQuestion,
          A,
          input({
            postId: post.publicId,
            expectedRevision: current.revision,
            resolved,
            ...(commentId ? { commentId } : {}),
          }),
        );
      };
      await resolve(true, self.publicId);
      expect((await communityGrowthMetrics(A.id, { db, env })).communityAnswerCount).toBe(0);
      await resolve(true, answer.publicId);
      await resolve(false);
      await resolve(true, answer.publicId);
      expect((await communityGrowthMetrics(B.id, { db, env })).communityAnswerCount).toBe(1);
      while (await consumeCommunityEvent({ db, env })) {}
      const [achievements] = await db.query(
        'SELECT user_id,achievement_key,reward_points_snapshot FROM user_achievements ORDER BY user_id',
      );
      expect(achievements).toEqual([
        {
          user_id: 'a',
          achievement_key: 'community_post_1',
          reward_points_snapshot: achievementsCatalog.find((item) => item.key === 'community_post_1').reward,
        },
        {
          user_id: 'b',
          achievement_key: 'community_answer_1',
          reward_points_snapshot: achievementsCatalog.find((item) => item.key === 'community_answer_1').reward,
        },
      ]);
      const current = await postDetail({ user: A, id: post.publicId, env, db });
      await run(withdrawPost, A, input({ postId: post.publicId, expectedRevision: current.revision }));
      expect((await communityGrowthMetrics(A.id, { db, env })).communityPostCount).toBe(1);
      expect(await communityGrowthMetrics(A.id, { db, env: {} })).toEqual({
        communityPostCount: 0,
        communityAnswerCount: 0,
      });
    },
  );

  it('provides the replied-to comment for navigation and hides root self-publication results', async () => {
    const post = await published();
    const parent = await run(createComment, A, input({ postId: post.publicId, body: '原评论' }));
    const reply = await run(createComment, B, input({ postId: post.publicId, replyTo: parent.publicId, body: '回复' }));
    const own = await ownComments({ user: B, env, db });
    expect(own.items.find((row) => row.publicId === reply.publicId)).toMatchObject({
      replyTo: parent.publicId,
      postTitle: '怎样整理资料？',
      canOpen: 1,
    });
    await run(submitPost, ROOT, postInput());
    expect((await results({ user: ROOT, env, db })).items).toHaveLength(0);
    const record = (await results({ user: A, env, db })).items[0];
    expect(record.title).toBe('怎样整理资料？');
    expect(record.action).toBe('approve');
  });
});
