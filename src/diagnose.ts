import type { AppDiagnosis, AppSummary, Deployment, SakooCloudClient } from "@sakoocloud/sdk";
import { redactLogLine } from "./security.js";

const LOG_TAIL_LINES = 80;
const RECENT_DEPLOYMENTS = 10;
const UNAVAILABLE = "unavailable";
const FAILED_DEPLOYMENT_STATUSES = new Set(["failed", "error"]);
const CRASHED_APP_STATUSES = new Set(["crashed", "error"]);

type Unavailable = typeof UNAVAILABLE;

interface AppBrief {
  id: string;
  name: string;
  status: string;
  runtime: string;
}

interface DeploymentBrief {
  id: string;
  status: string;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface Diagnosis {
  app: AppBrief | Unavailable;
  diagnosis: AppDiagnosis | Unavailable;
  deployment: DeploymentBrief | null | Unavailable;
  buildLogTail: string[] | null | Unavailable;
  runtimeLogTail: string[] | null | Unavailable;
  nextSteps: string[];
}

async function settle<T>(step: () => Promise<T>): Promise<T | Unavailable> {
  try {
    return await step();
  } catch {
    return UNAVAILABLE;
  }
}

const isAvailable = <T>(value: T | Unavailable): value is T => value !== UNAVAILABLE;

function briefApp({ id, name, status, runtime }: AppSummary): AppBrief {
  return { id, name, status, runtime };
}

function briefDeployment({ id, status, errorMessage, startedAt, finishedAt }: Deployment): DeploymentBrief {
  return { id, status, errorMessage: errorMessage === null ? null : redactLogLine(errorMessage), startedAt, finishedAt };
}

async function findDeployment(client: SakooCloudClient, appId: string, deployId?: string): Promise<Deployment | null> {
  if (deployId) return client.getDeployment(appId, deployId);
  const page = await client.getDeployments(appId, 1, RECENT_DEPLOYMENTS);
  const newest = [...page.data].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  return newest[0] ?? null;
}

async function buildLogTail(client: SakooCloudClient, appId: string, deployId: string): Promise<string[]> {
  const page = await client.getBuildLogs(appId, deployId, 0);
  return page.lines.slice(-LOG_TAIL_LINES).map(redactLogLine);
}

async function runtimeLogTail(client: SakooCloudClient, appId: string): Promise<string[]> {
  const lines = await client.getRuntimeLogs(appId, LOG_TAIL_LINES);
  return lines.slice(-LOG_TAIL_LINES).map(redactLogLine);
}

function deploymentFailed(deployment: DeploymentBrief | null | Unavailable): deployment is DeploymentBrief {
  return deployment !== null && isAvailable(deployment) && FAILED_DEPLOYMENT_STATUSES.has(deployment.status);
}

function isCrashing(app: AppBrief | Unavailable, diagnosis: AppDiagnosis | Unavailable): boolean {
  return (isAvailable(diagnosis) && diagnosis.state === "crashing") || (isAvailable(app) && CRASHED_APP_STATUSES.has(app.status));
}

function chooseNextSteps(result: Omit<Diagnosis, "nextSteps">): string[] {
  const steps: string[] = [];
  const { diagnosis, deployment } = result;
  if (isAvailable(diagnosis)) {
    if (diagnosis.state === "image_pull") steps.push("The image could not be pulled: check the image name, tag and registry credentials.");
    if (diagnosis.state === "crashing") steps.push("The app is crashing: read runtimeLogTail, the exit code and the restart count, then fix the cause in the code.");
    if (diagnosis.state === "pending") steps.push("The app is waiting to be scheduled: check sakoocloud_get_app_replicas and the plan and resource limits.");
  }
  if (deploymentFailed(deployment)) steps.push("The deployment failed: read buildLogTail for the failing step and fix it in the code.");
  const missing = Object.values(result).some((value) => value === UNAVAILABLE);
  if (missing) steps.push("Some data was unavailable: retry sakoocloud_diagnose, or call sakoocloud_get_app and sakoocloud_get_deployment directly.");
  if (steps.length === 0) steps.push("No failure was found: check domains, the allowlist and environment variables.");
  steps.push("Ask the user before redeploying or changing anything on SakooCloud.");
  return steps;
}

export async function diagnoseApp(client: SakooCloudClient, appId: string, deployId?: string): Promise<Diagnosis> {
  const [app, diagnosis, deployment] = await Promise.all([
    settle(async () => briefApp(await client.getApp(appId))),
    settle(() => client.getAppDiagnosis(appId)),
    settle(async () => {
      const found = await findDeployment(client, appId, deployId);
      return found ? briefDeployment(found) : null;
    }),
  ]);

  const [buildTail, runtimeTail] = await Promise.all([
    deploymentFailed(deployment) ? settle(() => buildLogTail(client, appId, deployment.id)) : null,
    isCrashing(app, diagnosis) ? settle(() => runtimeLogTail(client, appId)) : null,
  ]);

  const partial = { app, diagnosis, deployment, buildLogTail: buildTail, runtimeLogTail: runtimeTail };
  return { ...partial, nextSteps: chooseNextSteps(partial) };
}
