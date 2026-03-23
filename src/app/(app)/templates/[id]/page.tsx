"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";

type Template = {
  id: string;
  name: string;
  created_at: string;
  user_id: string;
};

type Exercise = {
  id: string;
  name: string;
  muscle_group: string | null;
};

type TemplateExercise = {
  id: string;
  template_id: string;
  exercise_id: string;
  sort_order: number;
  target_sets: number;
  rep_min: number;
  rep_max: number;
  increment_kg: number;
  start_weight_kg: number | null;
  created_at: string;
};

export default function TemplateDetailPage() {
  const router = useRouter();

  const params = useParams();
  const templateId = (params?.id as string | undefined) ?? null;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [template, setTemplate] = useState<Template | null>(null);

  const [allExercises, setAllExercises] = useState<Exercise[]>([]);
  const [items, setItems] = useState<TemplateExercise[]>([]);

  const [exercisesById, setExercisesById] = useState<Record<string, Exercise>>(
    {},
  );

  const [search, setSearch] = useState("");
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>("");
  const [adding, setAdding] = useState(false);

  const [starting, setStarting] = useState(false);

  const [dirty, setDirty] = useState(false);
  const [savingAll, setSavingAll] = useState(false);

  const filteredExerciseOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allExercises
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .filter((ex) => (q ? ex.name.toLowerCase().includes(q) : true));
  }, [allExercises, search]);

  async function reloadItems(currentTemplateId: string | null) {
    if (!currentTemplateId) return;

    const itemsRes = await supabase
      .from("template_exercises")
      .select(
        "id,template_id,exercise_id,sort_order,target_sets,rep_min,rep_max,increment_kg,start_weight_kg,created_at",
      )
      .eq("template_id", currentTemplateId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (itemsRes.error) {
      setError(itemsRes.error.message);
      return;
    }

    const data = (itemsRes.data ?? []) as TemplateExercise[];
    setItems(data);
    setDirty(false);

    // build exercisesById map
    const exerciseIds = Array.from(new Set(data.map((x) => x.exercise_id)));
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
  }

  useEffect(() => {
    const id = templateId;
    if (!id) return;

    async function boot() {
      setLoading(true);
      setError(null);

      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        router.replace("/login");
        return;
      }

      const tplRes = await supabase
        .from("templates")
        .select("*")
        .eq("id", id)
        .single();

      if (tplRes.error) {
        setError(tplRes.error.message);
        setLoading(false);
        return;
      }
      setTemplate(tplRes.data as Template);

      // Load all exercises for dropdown
      const exRes = await supabase
        .from("exercises")
        .select("id,name,muscle_group");
      if (exRes.error) {
        setError(exRes.error.message);
        setLoading(false);
        return;
      }

      const exData = (exRes.data ?? []) as Exercise[];
      setAllExercises(exData);
      setSelectedExerciseId(exData?.[0]?.id ?? "");

      await reloadItems(id);

      setLoading(false);
    }

    boot();
  }, [router, templateId]);

  async function addExercise(e: React.FormEvent) {
    e.preventDefault();
    if (!templateId) {
      setError('Missing template id (route param "id").');
      return;
    }
    if (!selectedExerciseId) return;

    setAdding(true);
    setError(null);

    const nextSort =
      items.length === 0 ? 0 : Math.max(...items.map((i) => i.sort_order)) + 1;

    const { error } = await supabase.from("template_exercises").insert({
      template_id: templateId,
      exercise_id: selectedExerciseId,
      sort_order: nextSort,
      target_sets: 3,
      rep_min: 6,
      rep_max: 10,
      increment_kg: 2.5,
      start_weight_kg: null,
    });

    setAdding(false);

    if (error) {
      setError(error.message);
      return;
    }

    await reloadItems(templateId);
  }

  async function removeItem(id: string) {
    setError(null);

    const { error } = await supabase
      .from("template_exercises")
      .delete()
      .eq("id", id);

    if (error) {
      setError(error.message);
      return;
    }

    setItems((prev) => prev.filter((x) => x.id !== id));
    setDirty(true);
  }

  function updateLocalItem(id: string, patch: Partial<TemplateExercise>) {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    );
    setDirty(true);
  }

  async function saveAll() {
    setError(null);

    if (!templateId) {
      setError('Missing template id (route param "id").');
      return;
    }

    // validate all items
    for (const it of items) {
      if (it.target_sets <= 0) {
        setError("All exercises must have Sets > 0");
        return;
      }
      if (it.rep_min <= 0 || it.rep_max < it.rep_min) {
        setError(
          "All exercises must have a valid rep range (rep_min > 0 and rep_max >= rep_min).",
        );
        return;
      }
    }

    setSavingAll(true);

    // bulk upsert: update all rows by id
    const payload = items.map((it) => ({
      id: it.id,
      target_sets: it.target_sets,
      rep_min: it.rep_min,
      rep_max: it.rep_max,
    }));

    const res = await supabase
      .from("template_exercises")
      .upsert(payload, { onConflict: "id" });

    setSavingAll(false);

    if (res.error) {
      setError(res.error.message);
      return;
    }

    setDirty(false);
  }

  async function startWorkout() {
    setError(null);

    if (!templateId) {
      setError('Missing template id (route param "id").');
      return;
    }

    if (dirty) {
      setError("You have unsaved changes. Click “Save changes” first.");
      return;
    }

    setStarting(true);

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) {
      setStarting(false);
      router.replace("/login");
      return;
    }

    const sessionRes = await supabase
      .from("sessions")
      .insert({
        user_id: user.id,
        template_id: templateId,
        started_at: new Date().toISOString(),
      })
      .select("id")
      .single();

    if (sessionRes.error) {
      setStarting(false);
      setError(sessionRes.error.message);
      return;
    }

    const sessionId = sessionRes.data.id as string;

    const tplItemsRes = await supabase
      .from("template_exercises")
      .select(
        "exercise_id,sort_order,target_sets,rep_min,rep_max,increment_kg,start_weight_kg",
      )
      .eq("template_id", templateId)
      .order("sort_order", { ascending: true });

    if (tplItemsRes.error) {
      setStarting(false);
      setError(tplItemsRes.error.message);
      return;
    }

    const tplItems = (tplItemsRes.data ?? []) as Array<{
      exercise_id: string;
      sort_order: number;
      target_sets: number;
      rep_min: number;
      rep_max: number;
      increment_kg: number;
      start_weight_kg: number | null;
    }>;

    const seInsert = tplItems.map((t) => ({
      session_id: sessionId,
      exercise_id: t.exercise_id,
      sort_order: t.sort_order,
      target_sets: t.target_sets,
      rep_min: t.rep_min,
      rep_max: t.rep_max,
      increment_kg: t.increment_kg,
      start_weight_kg: t.start_weight_kg,
    }));

    const seRes = await supabase
      .from("session_exercises")
      .insert(seInsert)
      .select("id,target_sets,start_weight_kg");

    if (seRes.error) {
      setStarting(false);
      setError(seRes.error.message);
      return;
    }

    const sessionExercises = (seRes.data ?? []) as Array<{
      id: string;
      target_sets: number;
      start_weight_kg: number | null;
    }>;

    const setsToInsert = sessionExercises.flatMap((se) =>
      Array.from({ length: se.target_sets }).map((_, idx) => ({
        session_exercise_id: se.id,
        set_index: idx,
        weight_kg: se.start_weight_kg,
        reps: null,
      })),
    );

    if (setsToInsert.length > 0) {
      const setsRes = await supabase.from("session_sets").insert(setsToInsert);
      if (setsRes.error) {
        setStarting(false);
        setError(setsRes.error.message);
        return;
      }
    }

    setStarting(false);
    router.push(`/workout/${sessionId}`);
  }

  if (!templateId) {
    return (
      <div className="p-6 space-y-3">
        <p className="text-red-600">Missing template id in URL.</p>
        <button className="underline" onClick={() => router.push("/templates")}>
          ← Back
        </button>
      </div>
    );
  }

  if (loading) return <div className="p-6">Loading...</div>;

  if (error) {
    return (
      <div className="p-6 space-y-4">
        <button className="underline" onClick={() => router.push("/templates")}>
          ← Back
        </button>
        <p className="text-red-600">{error}</p>
      </div>
    );
  }

  if (!template) {
    return (
      <div className="p-6">
        <button className="underline" onClick={() => router.push("/templates")}>
          ← Back
        </button>
        <p>Template not found.</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <button
            className="underline text-sm"
            onClick={() => router.push("/templates")}
          >
            ← Back
          </button>
          <h1 className="text-2xl font-semibold mt-2">{template.name}</h1>
          {dirty ? (
            <div className="text-xs text-gray-600">Unsaved changes</div>
          ) : null}
        </div>

        <div className="flex items-center gap-3">
          <button
            className="rounded-md border px-4 py-2 disabled:opacity-50"
            type="button"
            disabled={!dirty || savingAll}
            onClick={saveAll}
          >
            {savingAll ? "Saving..." : "Save changes"}
          </button>

          <button
            className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50"
            type="button"
            disabled={starting || items.length === 0}
            onClick={startWorkout}
          >
            {starting ? "Starting..." : "Start workout"}
          </button>
        </div>
      </div>

      {/* Add exercise with search */}
      <div className="space-y-2 max-w-xl">
        <input
          className="w-full rounded-md border px-3 py-2"
          placeholder="Search exercises..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <form className="flex gap-2" onSubmit={addExercise}>
          <select
            className="flex-1 rounded-md border px-3 py-2"
            value={selectedExerciseId}
            onChange={(e) => setSelectedExerciseId(e.target.value)}
          >
            {filteredExerciseOptions.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name}
                {ex.muscle_group ? ` (${ex.muscle_group})` : ""}
              </option>
            ))}
          </select>

          <button
            className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50"
            disabled={adding || filteredExerciseOptions.length === 0}
            type="submit"
          >
            {adding ? "Adding..." : "Add"}
          </button>
        </form>
      </div>

      {/* Template exercises list */}
      <div className="space-y-3">
        {items.length === 0 ? (
          <p className="text-gray-600">No exercises yet. Add one above.</p>
        ) : (
          items.map((it) => {
            const ex = exercisesById[it.exercise_id];

            return (
              <div key={it.id} className="rounded-md border p-3 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="font-medium">{ex?.name ?? "Exercise"}</div>
                    <div className="text-xs text-gray-500">
                      {ex?.muscle_group ?? ""}
                    </div>
                  </div>

                  <button
                    className="underline text-sm"
                    type="button"
                    onClick={() => removeItem(it.id)}
                  >
                    Remove
                  </button>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 gap-3 items-end">
                  <div className="space-y-1">
                    <label className="text-xs text-gray-600">Sets</label>
                    <input
                      className="w-full rounded-md border px-3 py-2"
                      type="number"
                      min={1}
                      value={it.target_sets}
                      onChange={(e) =>
                        updateLocalItem(it.id, {
                          target_sets: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs text-gray-600">Rep min</label>
                    <input
                      className="w-full rounded-md border px-3 py-2"
                      type="number"
                      min={1}
                      value={it.rep_min}
                      onChange={(e) =>
                        updateLocalItem(it.id, {
                          rep_min: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs text-gray-600">Rep max</label>
                    <input
                      className="w-full rounded-md border px-3 py-2"
                      type="number"
                      min={1}
                      value={it.rep_max}
                      onChange={(e) =>
                        updateLocalItem(it.id, {
                          rep_max: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
