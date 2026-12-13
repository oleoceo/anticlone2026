import { runtime } from "../runtime/index.js";

export function bootstrap(
  installationId: string,
  endpoint: string,
  allowedOrigins: readonly string[],
  reportLabPath = false,
): void {
  runtime(installationId, endpoint, allowedOrigins, reportLabPath);
}
