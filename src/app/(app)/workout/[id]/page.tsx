"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";

type Exercise = {
  id: string;
  name: string;
  muscle_group: string | null;
};

type SessionExercise = {
  id: string;
  session_id: string;
  exercise_id: string;
  sort_order: number;
  target_sets: number;
  rep_min: number;
  rep_max: number;
  increment_kg: number;
  start_weight_kg: number | null;
};

type SessionSet = {
  id: string;
  session_exercise_id: string;
  set_index: number;
  weight_kg: number | null;
  reps: number | null;
};

type Session = {
  id: string;
  user_id: string;
  template_id: string | null;
  started_at: string;
  ended_at: string | null;
};

type LastSet = {
  weight_kg: number | null;
  reps: number | null;
};

function makeKey(exerciseId: string, setIndex: number) {
  return `${exerciseId}:${setIndex}`;
}

export default function WorkoutPage() {
  const router = useRouter();

  const params = useParams();
  const sessionId = (params?.id as string | undefined) ?? null;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [session, setSession] = useState<Session | null>(null);

  const [sessionExercises, setSessionExercises] = useState<SessionExercise[]>(
    [],
  );
  const [sets, setSets] = useState<Record<string, SessionSet[]>>({});
  const [finishing, setFinishing] = useState(false);

  // exercises lookup
  const [exercisesById, setExercisesById] = useState<Record<string, Exercise>>(
    {},
  );

  // progressive overload: key `${exercise_id}:${set_index}`
  const [lastByExerciseSet, setLastByExerciseSet] = useState<
    Record<string, LastSet>
  >({});

  async function load(currentSessionId: string) {
    setError(null);

    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) {
      router.replace("/login");
      return;
    }

    // 1) load session_exercises (NO join)
    const seRes = await supabase
      .from("session_exercises")
      .select(
        "id,session_id,exercise_id,sort_order,target_sets,rep_min,rep_max,increment_kg,start_weight_kg",
      )
      .eq("session_id", currentSessionId)
      .order("sort_order", { ascending: true });

    if (seRes.error) {
      setError(seRes.error.message);
      return;
    }

    const seData = (seRes.data ?? []) as SessionExercise[];
    setSessionExercises(seData);

    // 2) load exercises names for those exercise_ids
    const exerciseIds = Array.from(new Set(seData.map((x) => x.exercise_id)));
    if (exerciseIds.length > 0) {
      const exRes = await supabase
        .from("exercises")
        .select("id,name,muscle_group")
        .in("id", exerciseIds);

      if (exRes.error) {
        setError(exRes.error.message);
        return;
      }

      const map: Record<string, Exercise> = {};
      for (const ex of (exRes.data ?? []) as Exercise[]) map[ex.id] = ex;
      setExercisesById(map);
    } else {
      setExercisesById({});
    }

    // 3) load session_sets
    const seIds = seData.map((x) => x.id);
    if (seIds.length === 0) {
      setSets({});
      return;
    }

    const setRes = await supabase
      .from("session_sets")
      .select("id,session_exercise_id,set_index,weight_kg,reps")
      .in("session_exercise_id", seIds)
      .order("set_index", { ascending: true });

    if (setRes.error) {
      setError(setRes.error.message);
      return;
    }

    const grouped: Record<string, SessionSet[]> = {};
    for (const row of (setRes.data ?? []) as SessionSet[]) {
      grouped[row.session_exercise_id] ??= [];
      grouped[row.session_exercise_id].push(row);
    }
    setSets(grouped);
  }

  async function loadProgress(currentSessionId: string) {
    // load current session to know template_id + started_at + user_id
    const sRes = await supabase
      .from("sessions")
      .select("id,user_id,template_id,started_at,ended_at")
      .eq("id", currentSessionId)
      .single();

    if (sRes.error) {
      setError(sRes.error.message);
      return;
    }

    const current = sRes.data as Session;
    setSession(current);

    if (!current.template_id) {
      setLastByExerciseSet({});
      return;
    }

    // previous finished session for same template
    const prevRes = await supabase
      .from("sessions")
      .select("id,started_at,ended_at")
      .eq("user_id", current.user_id)
      .eq("template_id", current.template_id)
      .not("ended_at", "is", null)
      .lt("started_at", current.started_at)
      .order("started_at", { ascending: false })
      .limit(1);

    if (prevRes.error) {
      setError(prevRes.error.message);
      return;
    }

    const prev = prevRes.data?.[0];
    if (!prev) {
      setLastByExerciseSet({});
      return;
    }

    const prevSeRes = await supabase
      .from("session_exercises")
      .select("id,exercise_id")
      .eq("session_id", prev.id);

    if (prevSeRes.error) {
      setError(prevSeRes.error.message);
      return;
    }

    const prevSes = (prevSeRes.data ?? []) as Array<{
      id: string;
      exercise_id: string;
    }>;

    const seIdToExerciseId: Record<string, string> = {};
    for (const row of prevSes) seIdToExerciseId[row.id] = row.exercise_id;

    const prevSeIds = prevSes.map((x) => x.id);
    if (prevSeIds.length === 0) {
      setLastByExerciseSet({});
      return;
    }

    const prevSetsRes = await supabase
      .from("session_sets")
      .select("session_exercise_id,set_index,weight_kg,reps")
      .in("session_exercise_id", prevSeIds);

    if (prevSetsRes.error) {
      setError(prevSetsRes.error.message);
      return;
    }

    const map: Record<string, LastSet> = {};
    for (const row of (prevSetsRes.data ?? []) as Array<{
      session_exercise_id: string;
      set_index: number;
      weight_kg: number | null;
      reps: number | null;
    }>) {
      const exerciseId = seIdToExerciseId[row.session_exercise_id];
      if (!exerciseId) continue;

      map[makeKey(exerciseId, row.set_index)] = {
        weight_kg: row.weight_kg,
        reps: row.reps,
      };
    }

    setLastByExerciseSet(map);
  }

  useEffect(() => {
    if (!sessionId) return;

    async function boot() {
      setLoading(true);
      await load(sessionId!);
      await loadProgress(sessionId!);
      setLoading(false);
    }

    boot();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  function updateLocalSet(setId: string, patch: Partial<SessionSet>) {
    setSets((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        next[key] = next[key].map((s) =>
          s.id === setId ? { ...s, ...patch } : s,
        );
      }
      return next;
    });
  }

  const missingCount = useMemo(() => {
    const allSets = Object.values(sets).flat();
    return allSets.filter((s) => s.weight_kg == null || s.reps == null).length;
  }, [sets]);

  async function finishWorkout() {
    setError(null);

    if (!sessionId) {
      setError('Missing session id (route param "id").');
      return;
    }

    if (missingCount > 0) {
      setError("Fill in weight + reps for all sets before finishing.");
      return;
    }

    setFinishing(true);

    try {
      // save all sets
      const allSets = Object.values(sets).flat();
      const payload = allSets.map((s) => ({
        id: s.id,
        weight_kg: s.weight_kg,
        reps: s.reps,
      }));

      const saveRes = await supabase
        .from("session_sets")
        .upsert(payload, { onConflict: "id" });

      if (saveRes.error) {
        setError(saveRes.error.message);
        return;
      }

      // finish
      const endRes = await supabase
        .from("sessions")
        .update({ ended_at: new Date().toISOString() })
        .eq("id", sessionId);

      if (endRes.error) {
        setError(endRes.error.message);
        return;
      }

      router.push("/logbook");
    } finally {
      setFinishing(false);
    }
  }

  if (!sessionId) {
    return (
      <div className="p-6">
        <p className="text-red-600">Missing workout id in URL.</p>
        <button className="underline" onClick={() => router.push("/templates")}>
          ← Back
        </button>
      </div>
    );
  }

  if (loading) return <div className="p-6">Loading...</div>;
  if (error) return <div className="p-6 text-red-600">{error}</div>;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Workout</h1>
          <div className="text-sm text-gray-600">
            sessionId: {sessionId} · exercises: {sessionExercises.length}
          </div>
          {missingCount > 0 ? (
            <div className="text-xs text-gray-600">
              Missing entries: {missingCount} set(s)
            </div>
          ) : null}
        </div>

        <button
          className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50"
          disabled={finishing || missingCount > 0}
          onClick={finishWorkout}
        >
          {finishing
            ? "Finishing..."
            : missingCount > 0
              ? "Fill all sets"
              : "Finish"}
        </button>
      </div>

      {sessionExercises.length === 0 ? (
        <p className="text-gray-600">
          No exercises in this session. (Check if session_exercises +
          session_sets were created.)
        </p>
      ) : (
        sessionExercises.map((se) => {
          const ex = exercisesById[se.exercise_id];
          const seSets = sets[se.id] ?? [];

          return (
            <div key={se.id} className="rounded-md border p-4 space-y-3">
              <div>
                <div className="font-medium">{ex?.name ?? "Exercise"}</div>
                <div className="text-xs text-gray-500">
                  {ex?.muscle_group ?? ""}
                </div>
                <div className="text-sm text-gray-600">
                  Target: {se.target_sets} sets · {se.rep_min}-{se.rep_max} reps
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-gray-600">
                      <th className="py-2">Set</th>
                      <th className="py-2">Weight (kg)</th>
                      <th className="py-2">Reps</th>
                      <th className="py-2">Last time</th>
                      <th className="py-2">Δ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {seSets.map((s) => {
                      const last =
                        lastByExerciseSet[makeKey(se.exercise_id, s.set_index)];

                      const lastText =
                        last && (last.weight_kg != null || last.reps != null)
                          ? `${last.weight_kg ?? "—"}kg x ${last.reps ?? "—"}`
                          : "—";

                      let delta = "";
                      if (
                        last &&
                        last.weight_kg != null &&
                        last.reps != null &&
                        s.weight_kg != null &&
                        s.reps != null
                      ) {
                        if (
                          s.weight_kg === last.weight_kg &&
                          s.reps !== last.reps
                        ) {
                          const d = s.reps - last.reps;
                          delta = `${d >= 0 ? "+" : ""}${d} reps`;
                        } else if (
                          s.reps === last.reps &&
                          s.weight_kg !== last.weight_kg
                        ) {
                          const d = s.weight_kg - last.weight_kg;
                          delta = `${d >= 0 ? "+" : ""}${d} kg`;
                        } else {
                          const volNow = s.weight_kg * s.reps;
                          const volLast = last.weight_kg * last.reps;
                          const d = volNow - volLast;
                          delta = `${d >= 0 ? "+" : ""}${d.toFixed(0)} vol`;
                        }
                      }

                      return (
                        <tr key={s.id} className="border-t">
                          <td className="py-2">{s.set_index + 1}</td>
                          <td className="py-2">
                            <input
                              className="w-28 rounded-md border px-2 py-1"
                              type="number"
                              step="0.5"
                              value={s.weight_kg ?? ""}
                              onChange={(e) =>
                                updateLocalSet(s.id, {
                                  weight_kg:
                                    e.target.value === ""
                                      ? null
                                      : Number(e.target.value),
                                })
                              }
                            />
                          </td>
                          <td className="py-2">
                            <input
                              className="w-20 rounded-md border px-2 py-1"
                              type="number"
                              value={s.reps ?? ""}
                              onChange={(e) =>
                                updateLocalSet(s.id, {
                                  reps:
                                    e.target.value === ""
                                      ? null
                                      : Number(e.target.value),
                                })
                              }
                            />
                          </td>
                          <td className="py-2 text-gray-600">{lastText}</td>
                          <td className="py-2 text-gray-600">{delta || "—"}</td>
                        </tr>
                      );
                    })}

                    {seSets.length === 0 ? (
                      <tr>
                        <td className="py-2 text-gray-600" colSpan={5}>
                          No sets found for this exercise (session_sets
                          missing).
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>

              {session?.template_id ? null : (
                <div className="text-xs text-gray-600">
                  Note: this session has no template_id, so “Last time”
                  comparison is disabled.
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
