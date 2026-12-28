// robots.txt for every crawler (User-agent: *): what may be opened, and how long to wait between pages.

export function parseRobots(text = "") {
  const rules = [];
  let delay = 0;
  let mine = false;
  let inAgents = false;
  for (const raw of text.split(/\r?\n/)) {
    const m = /^\s*([\w-]+)\s*:\s*(.*?)\s*$/.exec(raw.replace(/#.*$/, ""));
    if (!m) continue;
    const field = m[1].toLowerCase();
    if (field === "user-agent") {
      mine = (inAgents && mine) || m[2] === "*";
      inAgents = true;
      continue;
    }
    if (field === "sitemap") continue;
    inAgents = false;
    if (!mine) continue;
    if (field === "crawl-delay") delay = Math.max(delay, Number(m[2]) || 0);
    if ((field === "disallow" || field === "allow") && m[2]) rules.push({ allow: field === "allow", length: m[2].length, test: pattern(m[2]) });
  }
  return { rules, delay };
}

function pattern(rule) {
  const end = rule.endsWith("$");
  const body = (end ? rule.slice(0, -1) : rule).split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp(`^${body}${end ? "$" : ""}`);
}

// The longest matching rule wins; Allow wins a tie
export function allowed(robots, url) {
  const u = new URL(url);
  const target = u.pathname + u.search;
  let best = null;
  for (const r of robots.rules) {
    if (r.test.test(target) && (!best || r.length > best.length || (r.length === best.length && r.allow))) best = r;
  }
  return !best || best.allow;
}
