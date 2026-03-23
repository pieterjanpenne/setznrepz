import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

export async function middleware(req: NextRequest) {
  const res = NextResponse.next();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value, options } of cookiesToSet) {
            res.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = req.nextUrl.pathname;

  const isAuthRoute = path.startsWith("/login") || path.startsWith("/register");

  const isPublicRoute =
    path === "/landing" || path.startsWith("/landing") || isAuthRoute;

  const isAppRoute =
    path.startsWith("/templates") ||
    path.startsWith("/logbook") ||
    path.startsWith("/workout") ||
    path.startsWith("/account");

  // Logged in users shouldn't see login/register
  if (user && isAuthRoute) {
    const url = req.nextUrl.clone();
    url.pathname = "/templates";
    return NextResponse.redirect(url);
  }

  // Not logged in users can't access app routes
  if (!user && isAppRoute) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // If someone visits "/" we decide where they go
  if (path === "/") {
    const url = req.nextUrl.clone();
    url.pathname = user ? "/templates" : "/landing";
    return NextResponse.redirect(url);
  }

  // Otherwise allow
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
