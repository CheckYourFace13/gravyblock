/** Read only: the observed stage of every requested item, in work order. `npx tsx --env-file=.env scripts/ops/handoffs.ts [open]` */
import { listHouseAccounts } from "../../src/lib/house";
import { currentHandoffs, loadHandoffMarks } from "../../src/lib/search-intel/handoff";
import { loadLiveStates, workOrder, type PrioritySite } from "../../src/lib/search-intel/handoff-state";
import { loadSignals, stagesOf } from "../../src/lib/search-intel/lifecycle";
import { loadQueue } from "../../src/lib/search-intel/recommendations";

(async () => {
  const sites: PrioritySite[] = [];
  const detail = new Map<string, string>();
  const count = { requested: 0, verified: 0, open: 0, acknowledged: 0, assigned: 0, started: 0, deployed: 0 };
  for (const h of await listHouseAccounts()) {
    const queue = await loadQueue(h.id);
    const marks = await loadHandoffMarks(h.id);
    const handed = currentHandoffs(queue, marks);
    const signals = await loadSignals(h.id);
    sites.push({ site: h.name, queue, handed, progress: [], live: await loadLiveStates(h.id) });
    for (const r of queue.filter((x) => handed.has(x.id) && x.status !== "dismissed")) {
      const s = stagesOf(r, handed.get(r.id)!, signals.get(r.id) ?? []);
      count.requested++;
      if (s.verified) count.verified++;
      else count.open++;
      for (const k of ["acknowledged", "assigned", "started", "deployed"] as const) if (s[k]) count[k]++;
      detail.set(`${h.name}:${r.ref}`, `sent ${s.sent} | ack ${s.acknowledged ?? "not observed"} | assigned ${s.assigned ?? "not observed"} | started ${s.started ?? "not observed"} | deployed ${s.deployed ?? "not observed"} | verified ${s.verified ?? "no"} | search ${s.search}`);
    }
  }
  console.log(JSON.stringify(count));
  workOrder(sites).forEach((r, n) => console.log(`${n + 1}. ${r.site} [${r.ref}] pri ${r.priority} ${r.title.slice(0, 80)}\n   ${detail.get(`${r.site}:${r.ref}`)}`));
  process.exit(0);
})().catch((e) => { console.error(String(e)); process.exit(1); });
