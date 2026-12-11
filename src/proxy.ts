import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

/**
 * Optimistic route protection: signed-out visitors are redirected to sign in
 * before /app renders. This is UX only. Real authorization happens in every
 * Convex function (see convex/lib/auth.ts).
 */
const isProtected = createRouteMatcher(["/app(.*)"]);

export default clerkMiddleware(async (auth, req) => {
  if (isProtected(req)) await auth.protect();
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
