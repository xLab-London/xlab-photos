function hit(specifier, fragment) {
  return specifier === fragment || specifier.endsWith(fragment);
}

export async function resolve(specifier, context, nextResolve) {
  const parent = context.parentURL ?? "";
  if (parent.includes("scripts/worker.ts")) {
    if (hit(specifier, "lib/db/pool.ts")) return mock("./mocks/pool.mjs");
    if (hit(specifier, "lib/integrations/drive-worker.ts")) return mock("./mocks/drive.mjs");
    if (hit(specifier, "lib/jobs/queue.ts")) return mock("./mocks/queue.mjs");
    if (hit(specifier, "lib/db/query.ts")) return mock("./mocks/query.mjs");
    if (specifier === "pg") return mock("./mocks/pg.mjs");
  }
  if (parent.includes("generate-video-thumbnails.ts") && hit(specifier, "lib/migration/db.ts")) {
    return mock("./mocks/migration.mjs");
  }
  return nextResolve(specifier, context);
}

function mock(relative) {
  return { url: new URL(relative, import.meta.url).href, shortCircuit: true };
}
