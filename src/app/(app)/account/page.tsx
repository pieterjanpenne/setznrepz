"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";

type UserView = {
  id: string;
  email: string | null;
};

export default function AccountPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    async function boot() {
      setLoading(true);
      setError(null);

      const { data, error } = await supabase.auth.getUser();
      if (error) {
        setError(error.message);
        setLoading(false);
        return;
      }

      if (!data.user) {
        router.replace("/login");
        return;
      }

      setUser({ id: data.user.id, email: data.user.email ?? null });
      setLoading(false);
    }

    boot();
  }, [router]);

  async function logout() {
    setLoggingOut(true);
    await supabase.auth.signOut();
    setLoggingOut(false);
    router.replace("/login");
  }

  if (loading) return <div>Loading...</div>;
  if (error) return <div className="text-red-600">{error}</div>;
  if (!user) return null;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Account</h1>

      <div className="rounded-md border p-4 space-y-2 text-sm">
        <div>
          <div className="text-gray-600">Email</div>
          <div className="font-medium">{user.email ?? "—"}</div>
        </div>

        <div>
          <div className="text-gray-600">User id</div>
          <div className="font-mono text-xs">{user.id}</div>
        </div>
      </div>

      <button
        className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50"
        onClick={logout}
        disabled={loggingOut}
      >
        {loggingOut ? "Logging out..." : "Logout"}
      </button>
    </div>
  );
}
