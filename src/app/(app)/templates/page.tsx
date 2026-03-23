"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";

type Template = {
  id: string;
  name: string;
  created_at: string;
  user_id: string;
};

export default function TemplatesPage() {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);

  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);

  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadTemplates() {
    setError(null);
    const { data, error } = await supabase
      .from("templates")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setError(error.message);
      return;
    }
    setTemplates((data ?? []) as Template[]);
  }

  useEffect(() => {
    async function boot() {
      setLoading(true);

      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        router.replace("/login");
        return;
      }

      setEmail(data.user.email ?? null);
      await loadTemplates();

      setLoading(false);
    }

    boot();
  }, [router]);

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  async function createTemplate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const name = newName.trim();
    if (!name) return;

    setCreating(true);

    // We set user_id explicitly; policy requires user_id = auth.uid()
    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) {
      router.replace("/login");
      return;
    }

    const { error } = await supabase.from("templates").insert({
      user_id: user.id,
      name,
    });

    setCreating(false);

    if (error) {
      setError(error.message);
      return;
    }

    setNewName("");
    await loadTemplates();
  }

  if (loading) {
    return <div className="p-6">Loading...</div>;
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Templates</h1>
          <p className="text-sm text-gray-600">
            Signed in as: <span className="font-medium">{email}</span>
          </p>
        </div>

        <button className="underline" onClick={signOut}>
          Sign out
        </button>
      </div>

      <form className="flex gap-2 max-w-lg" onSubmit={createTemplate}>
        <input
          className="flex-1 rounded-md border px-3 py-2"
          placeholder="New template name (e.g. Push Day)"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <button
          className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50"
          disabled={creating}
          type="submit"
        >
          {creating ? "Creating..." : "Create"}
        </button>
      </form>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      <div className="space-y-2">
        {templates.length === 0 ? (
          <p className="text-gray-600">
            No templates yet. Create your first one.
          </p>
        ) : (
          templates.map((t) => (
            <div
              key={t.id}
              className="rounded-md border p-3 cursor-pointer hover:bg-gray-50"
              onClick={() => router.push(`/templates/${t.id}`)}
            >
              <div className="font-medium">{t.name}</div>
              <div className="text-xs text-gray-500">
                Created: {new Date(t.created_at).toLocaleString()}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
