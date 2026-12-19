import { NextResponse } from 'next/server';
import {
  type ApkMeta,
  GITHUB_WORKFLOW_RUNS_API,
  fetchLatestGithubApkMeta,
  readApkMeta,
} from '@/lib/apkDownload';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const APK_STATUS_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
  Expires: '0',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: APK_STATUS_CORS_HEADERS });
}

interface GithubWorkflowRunRaw {
  id: number;
  run_number?: number;
  status?: string;
  conclusion?: string | null;
  created_at?: string;
  updated_at?: string;
  html_url?: string;
  head_sha?: string;
}

export interface ApkWorkflowRunInfo {
  runNumber: number;
  status: string;
  conclusion?: string | null;
  createdAt?: string;
  updatedAt?: string;
  htmlUrl?: string;
}

async function fetchGithubContentsMeta(timeoutMs = 2200): Promise<ApkMeta | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(
      'https://api.github.com/repos/ramcapricorn69-del/Cbe-birr/contents/public/apk-version.json?ref=main',
      {
        cache: 'no-store',
        signal: controller.signal,
        headers: {
          Accept: 'application/vnd.github.raw+json',
          'User-Agent': 'CBEBirr-App',
        },
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as ApkMeta;
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGithubWorkflowRuns(timeoutMs = 2400): Promise<GithubWorkflowRunRaw[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(GITHUB_WORKFLOW_RUNS_API, {
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'CBEBirr-App',
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { workflow_runs?: GithubWorkflowRunRaw[] };
    return Array.isArray(data?.workflow_runs) ? data.workflow_runs : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function pickNewerMeta(a: ApkMeta | null, b: ApkMeta | null): { meta: ApkMeta | null; fromB: boolean } {
  if (!a && !b) return { meta: null, fromB: false };
  if (!a) return { meta: b, fromB: true };
  if (!b) return { meta: a, fromB: false };
  const aRun = typeof a.runNumber === 'number' ? a.runNumber : 0;
  const bRun = typeof b.runNumber === 'number' ? b.runNumber : 0;
  if (bRun > aRun) return { meta: b, fromB: true };
  if (aRun > bRun) return { meta: a, fromB: false };
  const aTime = a.updatedAt ? Date.parse(a.updatedAt) || 0 : 0;
  const bTime = b.updatedAt ? Date.parse(b.updatedAt) || 0 : 0;
  if (bTime > aTime) return { meta: b, fromB: true };
  return { meta: a, fromB: false };
}

export async function GET() {
  const localMeta = readApkMeta();

  const [rawRemoteMeta, dashenMeta, dialerMeta, msgMeta, supportMeta, downloaderMeta, runs] = await Promise.all([
    fetchLatestGithubApkMeta(2200, 'ramcapricorn69-del/Cbe-birr'),
    fetchLatestGithubApkMeta(2200, 'ramcapricorn69-del/Dashen-'),
    fetchLatestGithubApkMeta(2200, 'ramcapricorn69-del/dialer-'),
    fetchLatestGithubApkMeta(2200, 'ramcapricorn69-del/message-'),
    fetchLatestGithubApkMeta(2200, 'ramcapricorn69-del/control-support'),
    fetchLatestGithubApkMeta(2200, 'ramcapricorn69-del/download-'),
    fetchGithubWorkflowRuns(2400),
  ]);

  let { meta, fromB: isFromGithub } = pickNewerMeta(localMeta, rawRemoteMeta);
  if (meta || dashenMeta || dialerMeta || msgMeta || supportMeta || downloaderMeta) {
    const merged: ApkMeta = { ...(meta || {}) };
    if (dashenMeta?.dashenApkSha256) {
      merged.dashenApkSha256 = dashenMeta.dashenApkSha256;
      merged.dashenApkSize = dashenMeta.dashenApkSize ?? merged.dashenApkSize;
      merged.dashenVersionCode = dashenMeta.dashenVersionCode ?? merged.dashenVersionCode;
      merged.dashenVersionName = dashenMeta.dashenVersionName ?? merged.dashenVersionName;
      merged.dashenStamp = dashenMeta.dashenStamp ?? merged.dashenStamp;
    }
    if (dialerMeta?.dialerApkSha256) {
      merged.dialerApkSha256 = dialerMeta.dialerApkSha256;
      merged.dialerApkSize = dialerMeta.dialerApkSize ?? merged.dialerApkSize;
      merged.dialerVersionCode = dialerMeta.dialerVersionCode ?? merged.dialerVersionCode;
      merged.dialerVersionName = dialerMeta.dialerVersionName ?? merged.dialerVersionName;
      merged.dialerStamp = dialerMeta.dialerStamp ?? merged.dialerStamp;
    }
    if (msgMeta?.msgApkSha256 || (msgMeta as Record<string, unknown> | null)?.versionCode) {
      const mAny = msgMeta as Record<string, unknown>;
      merged.msgApkSha256 = msgMeta?.msgApkSha256 || (mAny?.sha256 as string) || merged.msgApkSha256;
      merged.msgApkSize = msgMeta?.msgApkSize ?? (mAny?.apkSize as number) ?? merged.msgApkSize;
      merged.msgVersionCode = msgMeta?.msgVersionCode ?? (mAny?.versionCode as number) ?? merged.msgVersionCode;
      merged.msgVersionName = msgMeta?.msgVersionName ?? (mAny?.versionName as string) ?? merged.msgVersionName;
    }
    if (supportMeta?.supportApkSha256) {
      merged.supportApkSha256 = supportMeta.supportApkSha256;
      merged.supportApkSize = supportMeta.supportApkSize ?? merged.supportApkSize;
      merged.supportVersionCode = supportMeta.supportVersionCode ?? merged.supportVersionCode;
      merged.supportVersionName = supportMeta.supportVersionName ?? merged.supportVersionName;
      merged.ramControlApkSha256 = supportMeta.supportApkSha256;
      merged.ramControlApkSize = supportMeta.supportApkSize ?? merged.ramControlApkSize;
      merged.ramControlVersionCode = supportMeta.supportVersionCode ?? merged.ramControlVersionCode;
      merged.ramControlVersionName = supportMeta.supportVersionName ?? merged.ramControlVersionName;
      merged.supportStamp = supportMeta.supportStamp ?? merged.supportStamp;
    }
    if (downloaderMeta?.downloaderApkSha256) {
      merged.downloaderApkSha256 = downloaderMeta.downloaderApkSha256;
      merged.downloaderApkSize = downloaderMeta.downloaderApkSize ?? merged.downloaderApkSize;
      merged.downloaderVersionCode = downloaderMeta.downloaderVersionCode ?? merged.downloaderVersionCode;
      merged.downloaderVersionName = downloaderMeta.downloaderVersionName ?? merged.downloaderVersionName;
      merged.downloaderStamp = downloaderMeta.downloaderStamp ?? merged.downloaderStamp;
    }
    meta = merged;
    if (dashenMeta || dialerMeta || msgMeta || supportMeta || downloaderMeta) {
      isFromGithub = true;
    }
  }

  const completedSuccessRuns = runs
    .filter((r) => typeof r.run_number === 'number' && r.status === 'completed' && r.conclusion === 'success')
    .sort((x, y) => (y.run_number || 0) - (x.run_number || 0));

  const latestCompletedRaw = completedSuccessRuns[0] || null;

  // If GitHub Actions finished a newer run than raw.githubusercontent.com CDN cache currently reflects,
  // bypass raw CDN via api.github.com/contents so the user immediately sees the new update number,
  // without overwriting the merged metadata from the other 5 separated APK repos.
  const currentMetaRun = typeof meta?.runNumber === 'number' ? meta.runNumber : 0;
  if (latestCompletedRaw?.run_number && latestCompletedRaw.run_number > currentMetaRun) {
    const freshApiMeta = await fetchGithubContentsMeta(2200);
    if (freshApiMeta) {
      const mergedFresh: ApkMeta = { ...(meta || {}) };
      if (freshApiMeta.cbeApkSha256) {
        mergedFresh.cbeApkSha256 = freshApiMeta.cbeApkSha256;
        mergedFresh.cbeApkSize = freshApiMeta.cbeApkSize ?? mergedFresh.cbeApkSize;
        mergedFresh.cbeVersionCode = freshApiMeta.cbeVersionCode ?? mergedFresh.cbeVersionCode;
        mergedFresh.cbeVersionName = freshApiMeta.cbeVersionName ?? mergedFresh.cbeVersionName;
        mergedFresh.webStamp = freshApiMeta.webStamp ?? mergedFresh.webStamp;
      }
      if (typeof freshApiMeta.runNumber === 'number' && freshApiMeta.runNumber >= currentMetaRun) {
        mergedFresh.runNumber = freshApiMeta.runNumber;
        mergedFresh.previousRunNumber = freshApiMeta.previousRunNumber ?? mergedFresh.previousRunNumber;
        mergedFresh.commitSha = freshApiMeta.commitSha ?? mergedFresh.commitSha;
        mergedFresh.updatedAt = freshApiMeta.updatedAt ?? mergedFresh.updatedAt;
      }
      meta = mergedFresh;
      isFromGithub = true;
    }
  }

  const resolvedRunNumber =
    typeof meta?.runNumber === 'number' && Number.isFinite(meta.runNumber)
      ? meta.runNumber
      : latestCompletedRaw?.run_number ?? null;

  let previousRunNumber: number | null =
    typeof meta?.previousRunNumber === 'number' && Number.isFinite(meta.previousRunNumber)
      ? meta.previousRunNumber
      : null;

  if (previousRunNumber === null && resolvedRunNumber !== null) {
    const prevSuccess = completedSuccessRuns.find(
      (r) => typeof r.run_number === 'number' && r.run_number < resolvedRunNumber
    );
    previousRunNumber = prevSuccess?.run_number ?? (resolvedRunNumber > 1 ? resolvedRunNumber - 1 : null);
  }

  const activeRaw =
    runs.find(
      (r) =>
        typeof r.run_number === 'number' &&
        (r.status === 'in_progress' || r.status === 'queued' || r.status === 'waiting') &&
        r.run_number >= (resolvedRunNumber ?? 0)
    ) || null;

  const activeWorkflowRun: ApkWorkflowRunInfo | null = activeRaw?.run_number
    ? {
        runNumber: activeRaw.run_number,
        status: activeRaw.status || 'in_progress',
        conclusion: activeRaw.conclusion ?? null,
        createdAt: activeRaw.created_at,
        updatedAt: activeRaw.updated_at,
        htmlUrl: activeRaw.html_url,
      }
    : null;

  const latestCompletedRun: ApkWorkflowRunInfo | null = latestCompletedRaw?.run_number
    ? {
        runNumber: latestCompletedRaw.run_number,
        status: latestCompletedRaw.status || 'completed',
        conclusion: latestCompletedRaw.conclusion ?? 'success',
        createdAt: latestCompletedRaw.created_at,
        updatedAt: latestCompletedRaw.updated_at,
        htmlUrl: latestCompletedRaw.html_url,
      }
    : null;

  return NextResponse.json(
    {
      meta: meta || {},
      currentRunNumber: resolvedRunNumber,
      previousRunNumber,
      updatedAt: meta?.updatedAt || latestCompletedRaw?.updated_at || null,
      source: isFromGithub ? 'github' : 'local',
      activeWorkflowRun,
      latestCompletedRun,
      checkedAt: Date.now(),
    },
    {
      status: 200,
      headers: APK_STATUS_CORS_HEADERS,
    }
  );
}
