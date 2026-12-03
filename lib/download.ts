import type { Asset } from "@/lib/types";
/** Let the browser stream the signed download; never buffer an original in JS. */
export async function downloadAsset(asset: Asset) {
  const link = document.createElement("a");
  link.href = `/api/media/${encodeURIComponent(asset.id)}/download`;
  link.download = asset.display_filename;
  document.body.append(link);
  link.click();
  link.remove();
}
export function downloadAssets(ids: string[]) {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = "/api/export";
  form.target = "_blank";
  const input = document.createElement("input");
  input.type = "hidden";
  input.name = "ids";
  input.value = JSON.stringify(ids);
  form.append(input);
  document.body.append(form);
  form.submit();
  form.remove();
}
