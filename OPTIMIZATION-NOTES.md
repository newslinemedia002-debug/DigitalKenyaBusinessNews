# Supabase bandwidth optimization update

This update keeps the existing Supabase PostgreSQL database and application behavior while reducing unnecessary public reads.

## Changes

1. Public article-list queries now select only listing/SEO fields and omit the full `body` column.
2. Article detail pages fetch the full article row by `slug` only after the requested article is found in the published archive.
3. Search has its own cached, body-inclusive query so searching article text continues to work.
4. Public archive and search data use Next.js `unstable_cache` with a 5-minute revalidation period and a shared cache tag. Story writes and wire sync immediately expire that tag.
5. RSS is cached for five minutes with stale-while-revalidate instead of explicitly disabling all caching.
6. Removed the global `WireTicker` browser request and its public `/api/wire/tick` route. Wire synchronization remains available through the protected scheduled cron and authenticated newsroom refresh route.
7. The uploaded ZIP contained a Firebase service-account credential file. It has been excluded from this optimized ZIP; keep credentials in deployment environment variables and do not commit them.

## Deployment notes

- No database migration or schema change is required.
- Existing environment variables remain required: `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
- Keep `CRON_SECRET` configured for the protected scheduled wire refresh.
- The public cache revalidates every 300 seconds. Publishing/editing/deleting stories and a successful wire sync invalidate the cache tag.
- The search page still searches article bodies; its separate cache includes the body field, but it is only populated when a search request occurs.
- Verify the RSS feed, sitemap, article pages, dashboard, publishing, image upload and scheduled wire refresh after deployment.

## Important limitation

This is an application-side optimization. It cannot establish which Supabase service generated the reported egress. Compare Supabase per-service egress before and after deployment to measure the actual reduction.
