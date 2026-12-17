// Local stand-in for the Scryfall API, used by the e2e run (SCRYFALL_API_URL).
// Listens on 127.0.0.1 only.
import { createServer } from "node:http";

import { FIXTURE_CARDS, findCard, findFuzzy } from "./scryfall-fixtures";

const port = Number(process.env.E2E_SCRYFALL_PORT ?? 4010);

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };

  if (req.method === "POST" && url.pathname === "/cards/collection") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const identifiers = (JSON.parse(raw).identifiers ?? []) as { name: string }[];
    const data = [];
    const not_found = [];
    for (const id of identifiers) {
      const hit = findCard(id.name);
      if (hit) data.push(hit);
      else not_found.push(id);
    }
    return send(200, { object: "list", data, not_found });
  }

  if (req.method === "GET" && url.pathname === "/cards/named") {
    const hit = findFuzzy(url.searchParams.get("fuzzy") ?? "");
    return hit ? send(200, hit) : send(404, { object: "error", status: 404, code: "not_found" });
  }

  if (req.method === "GET" && url.pathname === "/cards/autocomplete") {
    const q = (url.searchParams.get("q") ?? "").toLowerCase();
    const data = FIXTURE_CARDS.filter((c) => c.name.toLowerCase().includes(q)).map((c) => c.name);
    return send(200, { object: "catalog", data });
  }

  send(404, { object: "error", status: 404, code: "not_found" });
});

server.listen(port, "127.0.0.1", () => console.log(`Scryfall fixtures on http://127.0.0.1:${port}`));
