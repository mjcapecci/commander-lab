import { computeGoldfishStats } from "@/lib/goldfish/summary";
import { listGoldfishGames } from "@/lib/goldfish-games";

import { GameList } from "./goldfish-games";

const fmt = (n: number | null) => (n === null ? "–" : n.toFixed(1));

export async function GoldfishStats({ userId, deckId }: { userId: string; deckId: string }) {
  const games = await listGoldfishGames(userId, deckId);
  const stats = computeGoldfishStats(games);

  return (
    <section className="card p-5">
      <h2 className="title-section mb-1">Goldfish stats</h2>
      {games.length === 0 ? (
        <p className="text-sm text-muted">
          No saved games yet. Press &quot;End game&quot; at the goldfish table to save one.
        </p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-3 gap-4">
            <div>
              <div className="caption">Games played</div>
              <div className="text-2xl font-semibold tabular-nums">{stats.games}</div>
            </div>
            <div>
              <div className="caption">Avg. mulligans</div>
              <div className="text-2xl font-semibold tabular-nums">{stats.avgMulligans.toFixed(2)}</div>
            </div>
            <div>
              <div className="caption">Avg. commander turn</div>
              <div className="text-2xl font-semibold tabular-nums">{fmt(stats.avgCommanderTurn)}</div>
              <div className="text-xs text-faint">
                Cast in {stats.commanderCastGames} of {stats.games} games
              </div>
            </div>
          </div>
          <h3 className="label mt-4">Average lands at the end of each turn</h3>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
            {stats.avgLandsByTurn.map((t) => (
              <div key={t.turn} className="text-center text-sm">
                <div className="text-xs text-muted">Turn {t.turn}</div>
                <div className="font-semibold tabular-nums">{fmt(t.avg)}</div>
              </div>
            ))}
          </div>
          <GameList
            deckId={deckId}
            games={games.map((g) => ({
              id: g.id,
              date: g.playedAt.toISOString().slice(0, 10),
              turns: g.turns,
              mulligans: g.mulligans,
              commanderTurn: g.commanderCasts.length ? Math.min(...g.commanderCasts.map((c) => c.turn)) : null,
            }))}
          />
        </>
      )}
    </section>
  );
}
