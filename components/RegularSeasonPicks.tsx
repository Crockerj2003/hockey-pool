"use client";

import { useState, useEffect, useCallback } from "react";
import { Game, Player, Pick as PickType } from "@/lib/types";
import {
  formatDisplayDate,
  formatLockTime,
  isWeekendLocked,
} from "@/lib/dates";
import GameCard from "@/components/GameCard";
import MissingPicks from "@/components/MissingPicks";
import PhoneReminders from "@/components/PhoneReminders";
import { Lock, Send, Loader2, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

export default function RegularSeasonPicks() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [selectedPlayer, setSelectedPlayer] = useState<string>("");
  const [games, setGames] = useState<Game[]>([]);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [existingPicks, setExistingPicks] = useState<PickType[]>([]);
  const [submittedIds, setSubmittedIds] = useState<string[]>([]);
  const [missingNames, setMissingNames] = useState<string[]>([]);
  const [lockTime, setLockTime] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPlayers = useCallback(async () => {
    try {
      const [playersRes, picksRes] = await Promise.all([
        fetch("/api/players", { cache: "no-store" }),
        fetch("/api/picks", { cache: "no-store" }),
      ]);
      const playersData = await playersRes.json();
      const picksData = await picksRes.json();
      setPlayers(playersData.players || []);
      setSubmittedIds(picksData.submitted_player_ids || []);
      setMissingNames(
        (picksData.missing_players || []).map((player: { name: string }) => player.name)
      );
      setLockTime(picksData.week?.lock_time || null);
    } catch {
      setError("Failed to load players");
    }
  }, []);

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const url = selectedPlayer
          ? `/api/picks?player_id=${selectedPlayer}`
          : "/api/picks";
        const res = await fetch(url, { cache: "no-store" });
        const data = await res.json();

        setGames(data.games || []);
        setLockTime(data.week?.lock_time || null);

        if (selectedPlayer && data.picks) {
          const pickMap: Record<string, string> = {};
          data.picks.forEach((p: PickType) => {
            if (p.picked_team) pickMap[p.game_id] = p.picked_team;
          });
          setPicks(pickMap);
          setExistingPicks(data.picks);
        } else if (!selectedPlayer) {
          setPicks({});
          setExistingPicks([]);
        }
      } catch {
        setError("Failed to load games");
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [selectedPlayer]
  );

  useEffect(() => {
    loadPlayers();
  }, [loadPlayers]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const saved = localStorage.getItem("hockey-pool-player");
    if (saved) setSelectedPlayer(saved);
  }, []);

  useEffect(() => {
    if (selectedPlayer && players.length > 0 && !players.some((p) => p.id === selectedPlayer)) {
      setSelectedPlayer("");
      setPicks({});
      setExistingPicks([]);
      localStorage.removeItem("hockey-pool-player");
    }
  }, [players, selectedPlayer]);

  useEffect(() => {
    const id = window.setInterval(() => {
      loadPlayers();
      loadData(true);
    }, 60000);
    return () => window.clearInterval(id);
  }, [loadPlayers, loadData]);

  const handlePlayerChange = (playerId: string) => {
    setSelectedPlayer(playerId);
    setPicks({});
    setExistingPicks([]);
    setSubmitted(false);
    setError(null);
    if (playerId) localStorage.setItem("hockey-pool-player", playerId);
    else localStorage.removeItem("hockey-pool-player");
  };

  const alreadySubmitted = existingPicks.length > 0;
  const locked = isWeekendLocked(lockTime);
  const canEdit = !!selectedPlayer && !locked && !alreadySubmitted;

  const handlePick = (gameId: string, team: string) => {
    if (!canEdit) return;
    setPicks((prev) => ({ ...prev, [gameId]: team }));
    setSubmitted(false);
  };

  const handleSubmit = async () => {
    if (!selectedPlayer || !canEdit) return;
    if (Object.keys(picks).length !== games.length) {
      setError("Pick a winner for every game before submitting.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const picksArray = Object.entries(picks).map(([game_id, picked_team]) => ({
        game_id,
        picked_team,
      }));

      const res = await fetch("/api/picks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          player_id: selectedPlayer,
          picks: picksArray,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to submit picks");
      } else {
        setSubmitted(true);
        await loadPlayers();
        await loadData(true);
        setTimeout(() => setSubmitted(false), 3000);
      }
    } catch {
      setError("Failed to submit picks");
    } finally {
      setSubmitting(false);
    }
  };

  const gamesByDate = games.reduce(
    (acc, game) => {
      if (!acc[game.game_date]) acc[game.game_date] = [];
      acc[game.game_date].push(game);
      return acc;
    },
    {} as Record<string, Game[]>
  );

  const sortedDates = Object.keys(gamesByDate).sort();
  const pickedCount = Object.keys(picks).length;
  const totalGames = games.length;
  const lockLabel = formatLockTime(lockTime);
  const hasFriday = games.some((game) => {
    const day = new Date(`${game.game_date}T12:00:00`).getDay();
    return day === 5;
  });

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Hockey Pool</h1>
        <p className="text-sm text-muted-foreground">
          Pick the winner of each game
        </p>
        {lockTime && !locked && (
          <p className="mt-2 text-sm text-foreground">
            Picks lock {lockLabel}.
          </p>
        )}
      </div>

      <div className="mb-4">
        <select
          value={selectedPlayer}
          onChange={(e) => handlePlayerChange(e.target.value)}
          className="w-full rounded-lg border border-border bg-card px-4 py-3 text-base text-foreground outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="">Select your name...</option>
          {players.map((p) => (
            <option key={p.id} value={p.id}>
              {submittedIds.includes(p.id) ? `${p.name} (submitted)` : p.name}
            </option>
          ))}
        </select>
      </div>

      {!selectedPlayer && games.length > 0 && (
        <div className="mb-4 rounded-lg bg-secondary/60 px-4 py-3 text-sm text-muted-foreground">
          Select your name to pick winners.
        </div>
      )}

      {selectedPlayer && <PhoneReminders playerId={selectedPlayer} />}

      {!locked && (
        <MissingPicks names={missingNames} lockLabel={lockLabel} />
      )}

      {alreadySubmitted && !locked && (
        <div className="mb-4 flex items-center gap-2 rounded-lg bg-green-500/10 px-4 py-3 text-sm text-green-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            Your picks are in. You can review them below until they lock{" "}
            {lockLabel}.
          </span>
        </div>
      )}

      {locked && (
        <div className="mb-4 flex items-center gap-2 rounded-lg bg-yellow-500/10 px-4 py-3 text-sm text-yellow-400">
          <Lock className="h-4 w-4 shrink-0" />
          <span>Picks are locked. The first game has started.</span>
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-400">
          {error}
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      )}

      {!loading && games.length === 0 && (
        <div className="py-12 text-center text-muted-foreground">
          <p className="text-lg font-medium">No games this weekend</p>
          <p className="text-sm">Check back when games are synced</p>
        </div>
      )}

      {!loading && games.length > 0 && !hasFriday && (
        <p className="mb-4 text-sm text-muted-foreground">
          No Friday games this weekend. The slate starts on the first day below.
        </p>
      )}

      {!loading &&
        sortedDates.map((date) => (
          <div key={date} className="mb-6">
            <h2 className="mb-3 text-lg font-semibold">
              {formatDisplayDate(date)}
            </h2>
            <div className="space-y-3">
              {gamesByDate[date].map((game) => (
                <GameCard
                  key={game.id}
                  game={game}
                  pickedTeam={picks[game.id]}
                  onPick={canEdit ? handlePick : undefined}
                  locked={!canEdit}
                  showResult={locked}
                />
              ))}
            </div>
          </div>
        ))}

      {canEdit && games.length > 0 && (
        <div className="fixed bottom-16 left-0 right-0 z-40 border-t border-border bg-background/95 p-4 backdrop-blur">
          <div className="mx-auto max-w-lg">
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="text-muted-foreground">
                {pickedCount}/{totalGames} games picked
              </span>
            </div>
            <button
              onClick={handleSubmit}
              disabled={submitting || pickedCount !== totalGames}
              className={cn(
                "flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-base font-semibold transition-all",
                submitted
                  ? "bg-green-500 text-white"
                  : "bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.98]",
                (submitting || pickedCount !== totalGames) && "opacity-50"
              )}
            >
              {submitting ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : submitted ? (
                <>
                  <CheckCircle2 className="h-5 w-5" />
                  Picks Saved!
                </>
              ) : (
                <>
                  <Send className="h-5 w-5" />
                  Submit Picks
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {canEdit && games.length > 0 && <div className="h-28" />}
    </div>
  );
}
