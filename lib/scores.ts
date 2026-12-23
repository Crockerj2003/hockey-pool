import { fetchNHLScores } from "@/lib/nhl";
import { Game } from "@/lib/types";

export async function attachLiveScores(games: Game[]): Promise<Game[]> {
  if (games.length === 0) return games;

  const dates = Array.from(new Set(games.map((game) => game.game_date)));
  const byNhlId = new Map<
    number,
    { home: number | null; away: number | null }
  >();

  await Promise.all(
    dates.map(async (date) => {
      try {
        const scores = await fetchNHLScores(date);
        for (const game of scores.games || []) {
          byNhlId.set(game.id, {
            home:
              typeof game.homeTeam.score === "number" ? game.homeTeam.score : null,
            away:
              typeof game.awayTeam.score === "number" ? game.awayTeam.score : null,
          });
        }
      } catch {
        // Future dates can 404 until the NHL posts a scoreboard.
      }
    })
  );

  return games.map((game) => {
    const score = byNhlId.get(game.nhl_game_id);
    if (!score) return game;
    return {
      ...game,
      home_score: score.home,
      away_score: score.away,
    };
  });
}
