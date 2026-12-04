/** Reads robots.txt the way Google does for our checks: the Googlebot group, else "*"; the longest matching rule wins and Allow wins a tie. */
export function blockedBy(path: string, robotsTxt: string): string | null {
  const groups: Array<{ agents: string[]; rules: Array<[string, string]> }> = [];
  let cur: (typeof groups)[number] | null = null;
  for (const raw of robotsTxt.split(/\r?\n/)) {
    const line = raw.split("#")[0]!.trim();
    const i = line.indexOf(":");
    if (i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase();
    const v = line.slice(i + 1).trim();
    if (k === "user-agent") {
      if (!cur || cur.rules.length) groups.push((cur = { agents: [], rules: [] }));
      cur.agents.push(v.toLowerCase());
    } else if ((k === "allow" || k === "disallow") && cur && v) cur.rules.push([k, v]);
  }
  const mine = groups.filter((g) => g.agents.includes("googlebot"));
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
  let best: [string, string] | null = null;
  for (const [k, v] of rules) {
    const anchored = v.endsWith("$");
    const body = (anchored ? v.slice(0, -1) : v).split("*").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    if (new RegExp(`^${body}${anchored ? "$" : ""}`).test(path) && (!best || v.length > best[1].length || (v.length === best[1].length && k === "allow"))) best = [k, v];
  }
  return best && best[0] === "disallow" ? best[1] : null;
}
