import { PgBoss } from "pg-boss";
export interface MediaJob {
  assetId: string;
  workspaceId: string;
  userId: string;
  operation: "thumbnail" | "compress" | "drive_import";
}
let queue: Promise<PgBoss> | undefined;
export function mediaQueue() {
  if (!process.env.QUEUE_DATABASE_URL)
    throw new Error("QUEUE_DATABASE_URL is required");
  return (queue ??= (async () => {
    const boss = new PgBoss({
      connectionString: process.env.QUEUE_DATABASE_URL!,
      schema: "pgboss",
      migrate: false,
    });
    boss.on("error", (error) =>
      console.error("Queue connection error", error.message),
    );
    await boss.start();
    await boss.createQueue("media", {
      retryLimit: 4,
      retryDelay: 30,
      retryBackoff: true,
      expireInSeconds: 600,
    });
    return boss;
  })());
}
export async function enqueueMedia(job: MediaJob) {
  return (await mediaQueue()).send("media", job, {
    singletonKey: `${job.workspaceId}:${job.assetId}:${job.operation}`,
  });
}
