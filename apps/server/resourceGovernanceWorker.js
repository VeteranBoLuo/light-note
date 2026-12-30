#!/usr/bin/env node

import { createVisitorExampleMaintenancePoller } from './util/services/visitorExampleScheduleService.js';
import { scanMemberHistory } from './util/memberHistory.js';
import { processMemberTags } from './util/memberTagWorker.js';
import os from 'node:os';
import { ensureBookmarkArchiveSchema, processBookmarkArchive } from './util/bookmarkArchiveJobs.js';
import pool from './db/index.js';
import { createBookmarkAutoCheckPoller } from './util/bookmarkAutoCheck.js';
import { ensureMembershipSchema } from './util/lifetimeMembership.js';
import { createMissingDomainPoller, processBookmarkHealthScanBatch } from './util/linkHealth.js';
import { ensureOrganizeSchema } from './util/organizeSchema.js';
import { ensureResourceGovernanceSchema } from './util/resourceGovernanceSchema.js';
import { claimGovernanceScan, runGovernanceScan } from './util/resourceGovernance/scanService.js';
import { claimCleanupJob, runCleanupJob } from './util/resourceGovernance/jobService.js';
import { resourceGovernanceCleanupEnabled, resourceGovernanceScanEnabled } from './util/resourceGovernance/registry.js';
import { stableAgentErrorCode } from './util/agent/logSafety.js';

const workerId = `${os.hostname()}:${process.pid}`;
const pollMs = Math.max(500, Number.parseInt(process.env.RESOURCE_GOVERNANCE_WORKER_POLL_MS || '1500', 10));
let stopping = false;
const pollVisitorExamples = createVisitorExampleMaintenancePoller(pool);
const pollMissingDomains = createMissingDomainPoller();
const pollBookmarkAutoCheck = createBookmarkAutoCheckPoller();

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function repeat(name, step) {
  while (!stopping) {
    try {
      if (!(await step())) await wait(pollMs);
    } catch (error) {
      console.error('[resource-governance-worker] %s failed code=%s', name, stableAgentErrorCode(error));
      await wait(pollMs * 2);
    }
  }
}

async function govern() {
  await pollVisitorExamples();
  let handled = false;
  if (resourceGovernanceScanEnabled()) {
    const scan = await claimGovernanceScan(workerId);
    if (scan) {
      handled = true;
      await runGovernanceScan(scan, workerId);
    }
  }
  if (resourceGovernanceCleanupEnabled()) {
    const job = await claimCleanupJob(workerId);
    if (job) {
      handled = true;
      await runCleanupJob(job, workerId);
    }
  }
  // 手动检查和会员自动检测每轮各处理一批，谁都不会一直等另一边查完。
  if (await processBookmarkHealthScanBatch(workerId)) handled = true;
  if (await pollBookmarkAutoCheck()) handled = true;
  if (await pollMissingDomains()) handled = true;
  return handled;
}

async function run() {
  await Promise.all([
    ensureResourceGovernanceSchema(),
    ensureOrganizeSchema(),
    ensureBookmarkArchiveSchema(),
    ensureMembershipSchema(),
  ]);
  console.log(
    '[resource-governance-worker] started id=%s scan=%s cleanup=%s bookmarkHealth=true',
    workerId,
    resourceGovernanceScanEnabled(),
    resourceGovernanceCleanupEnabled(),
  );
  // 存档单独循环，不用等一批检查结束。
  await Promise.all([repeat('loop', govern), repeat('archive', processBookmarkArchive), repeat('auto-tags', async () => {
    await scanMemberHistory(pool);
    const worked = await processMemberTags();
    // 不持有连接或租约等待下一轮。
    if (worked) await wait(4000);
    return worked;
  })]);
  console.log('[resource-governance-worker] stopped');
}

function stop() {
  stopping = true;
}

process.on('SIGINT', stop);
process.on('SIGTERM', stop);

run()
  .catch((error) => {
    console.error('[resource-governance-worker] startup failed code=%s', stableAgentErrorCode(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await pool.end();
    } catch (error) {
      console.error('[resource-governance-worker] shutdown failed code=%s', stableAgentErrorCode(error));
      process.exitCode = 1;
    }
  });
