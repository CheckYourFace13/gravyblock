// External listing records for house sites (see src/lib/search-intel/placements-pipeline.ts). Nothing here submits anything anywhere.
//   list:      tsx --env-file=.env scripts/ops/placements.ts list "send fable"
//   verify:    tsx --env-file=.env scripts/ops/placements.ts verify "send fable"
//   submitted: tsx --env-file=.env scripts/ops/placements.ts submitted "send fable" SaaSHub [listing url]
import { listHouseAccounts } from "../../src/lib/house";
import { loadPipeline, recordSubmission, STAGE_LABEL, syncPipeline, verifyPlacements } from "../../src/lib/search-intel/placements-pipeline";

async function main() {
  const [cmd, site, platform, url] = process.argv.slice(2);
  const h = (await listHouseAccounts()).find((x) => x.name.toLowerCase() === (site ?? "").toLowerCase());
  if (!h) throw new Error("unknown house site");
  if (cmd === "submitted") {
    console.log((await recordSubmission(h.id, platform ?? "", url ?? null)) ? "recorded; GravyBlock verifies the listing on its next daily check" : "no such listing record");
    return;
  }
  await syncPipeline(h.id, h.name);
  if (cmd === "verify") console.log(JSON.stringify(await verifyPlacements(h.id, h.name, new Date(Date.now() + 86_400_000))));
  for (const r of await loadPipeline(h.id)) console.log(`${r.platform.padEnd(30)} ${STAGE_LABEL[r.stage].padEnd(34)} ${r.listingUrl ?? ""}`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => setTimeout(() => process.exit(), 300));
