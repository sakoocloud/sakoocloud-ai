import { createHttpServer, stopHttpServer } from "./http-server.js";
import { loadSettings } from "./settings.js";

const SHUTDOWN_GRACE_MS = 8_000;

function start(): void {
  const settings = loadSettings(process.env);
  const server = createHttpServer(settings);
  server.on("error", fail);
  server.listen(settings.port);

  const stop = () => void stopHttpServer(server, SHUTDOWN_GRACE_MS).then(() => process.exit(0));
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}

function fail(error: unknown): void {
  console.error(error instanceof Error ? error.message : "The server could not start.");
  process.exit(1);
}

try {
  start();
} catch (error) {
  fail(error);
}
