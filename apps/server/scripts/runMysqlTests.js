import { spawn } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import mysql from 'mysql2/promise';

// These suites create and remove their own random schemas. Never load application .env.
const suites = {
  'util/noteImport/noteImport.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/tagSpaceScope.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/captureDraft/captureDraft.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/bookmarkCreateReceipt.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/aiSkill/todoMembership.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/aiSkill/tagReadingScope.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/agentIntegration/grants.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/agentIntegration/sharedTools.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/adminModelUsage.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/adminAgentAccess.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/aiLevelGifts.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/updateLogProductVersion.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/afdianReconciliation.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/cloudMultipartUpload.mysql.test.js': 'Q01_TEST_MYSQL_SOCKET',
  'util/services/githubAccountBinding.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/sessionStore.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/accountEmail.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/securityRegressions.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/growth.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/growthClaim.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/knowledgeManor.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/leaderboard.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/knowledgeManorNudges.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/manorAdmin.mysql.test.js':'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/lotteryHistoryService.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/inventoryAcquisitionService.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/pointsEarningC8Preparation.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/dailyBriefTodoFacts.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/dailyBriefWorkshop.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/bookmarkImportService.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/publicResources/publicResources.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/weeklyReport.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/annualReport/annualReport.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/previewJobQueue.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/filePreview/heif.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/imagePreview/lifecycle.test.js': 'IMAGE_PREVIEW_TEST_SOCKET',
  'util/bookmarkArchiveStatus.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/linkHealth.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/bookmarkAutoCheck.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/movedBookmark.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/security/services/autoResponse.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/adminAsyncJobHealth.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/infraAlerts.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/queueClaimIdle.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/points.backgrounds.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/points.storageLimits.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/aiAdoption.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/visitorExampleScheduleService.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/rootChatSubscription.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/notificationSourceScope.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/nativeNotificationSync.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/huaweiPushDelivery.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/communityChatPushPresentation.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/organizeWorkerDiagnostics.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/organizeSuggestionRead.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'router/file.confirmUpload.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/cloudLegacyObjectLifecycle.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/cloudFileRenameStaging.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/aiOutboundDispatchGuard.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/personalKnowledgeSearch.read.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/todoWorkspaceService.test.js': 'TODO_WORKSPACE_TEST_SOCKET',
  'util/services/todoReminderPause.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/todoTrash.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/aiCapabilities/capabilities.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/searchSeekPagination.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/searchRelevancePagination.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/loginPasswordState.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/userIpLocationService.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/collectionForms/service.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/cloudFileRestore.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/trashListService.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/initialTodoPlanUpgrade.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/dataExport/service.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/dataRestore/dataRestore.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/communityFeed/feed.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/toolboxPinnedToolsService.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/resourceReuseService.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'router_handle/noteLibraryHandle.persistence.mysql.test.js': 'P01_TEST_MYSQL_SOCKET',
  'router_handle/shareLifecycle.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'router_handle/workbenchRecentNotes.mysql.test.js': 'Q01_TEST_MYSQL_SOCKET',
  'router_handle/adminRecentTodos.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'router_handle/adminLists.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'router_handle/adminOverview.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/managedCloudUpload.concurrent.mysql.test.js': 'Q01_TEST_MYSQL_SOCKET',
  'util/services/noteTreeService.move.mysql.test.js': 'API_SORT_MYSQL_SOCKET',
  'util/services/noteTreeService.placement.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/noteTreeService.read.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/growthMeasurement.mysql.test.js': 'M01_TEST_MYSQL_SOCKET',
  'util/services/coreUsageReport.mysql.test.js': 'M02_TEST_MYSQL_SOCKET',
  'util/toolbox/itemDetails.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/toolbox/taskList.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'router/resourceStats.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/fileCategory.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/organizeTagMerge.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
  'util/services/frequentBookmarkService.mysql.test.js': 'LIGHTNOTE_TEST_MYSQL_SOCKET',
};

async function main() {
  const socket = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
  if (!socket || !/^\/(?:private\/)?tmp\//.test(socket)) {
    throw new Error('Set LIGHTNOTE_TEST_MYSQL_SOCKET to a disposable MySQL socket under /tmp.');
  }
  const resolved = await realpath(socket);
  if (!/^\/(?:private\/)?tmp\//.test(resolved) || !(await stat(resolved)).isSocket()) {
    throw new Error('A real temporary Unix socket is required; TCP and non-temporary symlinks are rejected.');
  }
  const db = await mysql.createConnection({ socketPath: resolved, user: 'root', connectTimeout: 5000 });
  try {
    const [[row]] = await db.query('SELECT VERSION() AS version, @@global.skip_networking AS isolated');
    if (!/^(5\.7\.|8\.)/.test(row.version) || /mariadb/i.test(row.version) || Number(row.isolated) !== 1) {
      throw new Error('Use a disposable MySQL 5.7/8 instance started with --skip-networking.');
    }
    if (process.env.CI && !row.version.startsWith('5.7.')) {
      throw new Error('CI must exercise the production MySQL 5.7 compatibility baseline.');
    }
    console.log(`[mysql-tests] MySQL ${row.version}; isolated socket; ${Object.keys(suites).length} suites`);
  } finally {
    await db.end();
  }

  const dir = await mkdtemp('/tmp/light-note-mysql-results-');
  try {
    const reportPath = `${dir}/results.json`;
    const require = createRequire(import.meta.url);
    const vitest = fileURLToPath(new URL('vitest.mjs', pathToFileURL(require.resolve('vitest/package.json'))));
    const code = await new Promise((resolve, reject) => {
      const child = spawn(
        process.execPath,
        [
          vitest,
          'run',
          ...Object.keys(suites),
          '--maxWorkers=2',
          '--reporter=default',
          '--reporter=json',
          `--outputFile.json=${reportPath}`,
        ],
        {
          cwd: fileURLToPath(new URL('../', import.meta.url)),
          stdio: 'inherit',
          env: {
            ...process.env,
            NODE_ENV: 'test',
            ...Object.fromEntries(Object.values(suites).map((key) => [key, resolved])),
          },
        },
      );
      child.once('error', reject);
      child.once('exit', (status) => resolve(status ?? 1));
    });
    if (code !== 0) throw new Error('MySQL integration tests failed.');
    const report = JSON.parse(await readFile(reportPath, 'utf8'));
    if (!report.success) throw new Error('MySQL test report contains failures.');
    // A green run with missing/disabled fixtures must not silently pass the release gate.
    for (const suite of Object.keys(suites)) {
      const result = report.testResults?.find((item) => item.name.endsWith(`/${suite}`));
      if (!result?.assertionResults?.length || result.assertionResults.some((item) => item.status !== 'passed')) {
        throw new Error(`MySQL suite was missing, skipped or failed: ${suite}`);
      }
    }
    console.log(`[mysql-tests] ${report.numPassedTests} tests passed; no skipped suites.`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`[mysql-tests] ${error.code || error.message}`);
  process.exitCode = 1;
});
