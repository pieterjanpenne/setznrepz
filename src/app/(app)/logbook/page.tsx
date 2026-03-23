"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";

type Session = {
  id: string;
  user_id: string;
  template_id: string | null;
  started_at: string;
  ended_at: string | null;
};

type Template = {
  id: string;
  name: string;
};

export default function LogbookPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [sessions, setSessions] = useState<Session[]>([]);
  const [templatesById, setTemplatesById] = useState<Record<string, Template>>(
    {},
  );

  const [search, setSearch] = useState("");

  useEffect(() => {
    async function boot() {
      setLoading(true);
      setError(null);

      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        router.replace("/login");
        return;
      }
      setEmail(userData.user.email ?? null);

      // 1) sessions
      const sessionsRes = await supabase
        .from("sessions")
        .select("id,user_id,template_id,started_at,ended_at")
        .order("started_at", { ascending: false });

      if (sessionsRes.error) {
        setError(sessionsRes.error.message);
        setLoading(false);
        return;
      }

      const sess = (sessionsRes.data ?? []) as Session[];
      setSessions(sess);

      // 2) templates for those sessions
      const templateIds = Array.from(
        new Set(sess.map((s) => s.template_id).filter(Boolean)),
      ) as string[];

      if (templateIds.length > 0) {
        const templatesRes = await supabase
          .from("templates")
          .select("id,name")
          .in("id", templateIds);

        if (templatesRes.error) {
          setError(templatesRes.error.message);
          setLoading(false);
          return;
        }

        const map: Record<string, Template> = {};
        for (const t of (templatesRes.data ?? []) as Template[]) {
          map[t.id] = t;
        }
        setTemplatesById(map);
      } else {
        setTemplatesById({});
      }

      setLoading(false);
    }

    boot();
  }, [router]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sessions;

    return sessions.filter((s) => {
      const name =
        (s.template_id ? templatesById[s.template_id]?.name : undefined) ??
        "Workout";
      return name.toLowerCase().includes(q);
    });
  }, [sessions, templatesById, search]);

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/login");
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

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Logbook</h1>
          <p className="text-sm text-gray-600">
            Signed in as: <span className="font-medium">{email}</span>
          </p>
        </div>

        <div className="flex items-center gap-4">
          <button
            className="underline"
            onClick={() => router.push("/templates")}
          >
            Templates
          </button>
          <button className="underline" onClick={signOut}>
            Sign out
          </button>
        </div>
      </div>

      <input
        className="w-full max-w-lg rounded-md border px-3 py-2"
        placeholder='Search by workout name (e.g. "push")'
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      {filtered.length === 0 ? (
        <p className="text-gray-600">No workouts match your search.</p>
      ) : (
        <div className="space-y-2">
          {filtered.map((s) => {
            const templateName =
              (s.template_id
                ? templatesById[s.template_id]?.name
                : undefined) ?? "Workout";

            const started = new Date(s.started_at).toLocaleString();
            const ended = s.ended_at
              ? new Date(s.ended_at).toLocaleString()
              : null;

            return (
              <div
                key={s.id}
                className="rounded-md border p-3 hover:bg-gray-50 cursor-pointer"
                onClick={() => router.push(`/workout/${s.id}`)}
              >
                <div className="font-medium">{templateName}</div>
                <div className="text-xs text-gray-500">
                  Started: {started}
                  {ended ? ` · Ended: ${ended}` : " · (in progress)"}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
