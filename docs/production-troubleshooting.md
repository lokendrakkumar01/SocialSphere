# SocialSphere production troubleshooting

## Diagnose in dependency order

1. **Check service health first.** Request `GET /api/v1/health` on the Render API URL. In Render logs, look for process restarts, memory exhaustion, MongoDB selection timeouts, Cloudinary timeouts, and Socket.IO disconnects. A frontend spinner is a symptom; check the corresponding browser Network request and API log line. Render Free web services sleep after 15 minutes without inbound traffic and take about a minute to wake; keeping first paint usable relies on the browser's saved feed/stories cache, while always-on response times require a paid web service.
2. **Check deployment wiring.** The frontend's `VITE_API_URL` and `VITE_WS_URL` are build-time settings for a standalone Render static site. Set them to the API service's `/api/v1` URL and origin, respectively, then redeploy the frontend. For Docker Compose, the bundled Nginx config proxies `/api`, `/uploads`, and `/socket.io` to the backend service.
3. **Check CORS.** Set `CLIENT_URLS` on the API to a comma-separated list of exact frontend origins (scheme and hostname, no path). Browser CORS errors are visible in DevTools; `curl` does not enforce browser CORS.
4. **Check MongoDB.** Confirm Atlas network access allows the Render service, the database user can read/write the selected database, and `MONGODB_URI` uses the production cluster. A successful process start is not enough: confirm the `/health` request and an authenticated profile request succeed.
5. **Check media independently.** Set all three Cloudinary credentials on the API service. Uploads use a longer bounded timeout than regular JSON requests. Production now returns an error if Cloudinary is missing or fails; it will not report success for a file stored on an ephemeral Render disk.

## Changes in this repository

- `client/nginx.conf` provides SPA fallback plus API, upload and WebSocket proxying for the Docker deployment.
- The API accepts explicit configured origins and validates required production JWT/admin secrets at startup.
- JSON requests have a 30-second timeout; media requests have a 125-second client timeout to allow Cloudinary to finish or fail clearly.
- Cloudinary errors are surfaced, temporary files are cleaned up, and production does not fall back to instance-local storage.
- New media uploads use a short-lived signed Cloudinary request: the browser uploads directly to Cloudinary, while the API only signs the request and never handles the large file body. This reduces Render bandwidth and request time. The API secret remains server-side.
- MongoDB indexes cover common feed, message, notification, story, report and conversation lookups. Conversation unread totals use one aggregation instead of one count query per conversation.
- Search expressions are escaped and capped, list endpoints cap page size, and private posts are checked on direct lookup.
- Conversation socket rooms and read receipts require participant membership. Notifications refresh from Socket.IO, and the messages page uses socket events instead of a 10-second polling loop.

## Render environment checklist

Configure API environment variables in Render (never commit real values):

```text
NODE_ENV=production
MONGODB_URI=<MongoDB Atlas connection string>
CLIENT_URLS=https://<frontend-domain>
JWT_ACCESS_SECRET=<random secret, at least 32 characters>
JWT_REFRESH_SECRET=<different random secret, at least 32 characters>
ADMIN_REGISTRATION_KEY=<random secret, at least 32 characters>
CLOUDINARY_CLOUD_NAME=<cloud name>
CLOUDINARY_API_KEY=<API key>
CLOUDINARY_API_SECRET=<API secret>
```

For the frontend build environment, set `VITE_API_URL=https://<api-domain>/api/v1` and `VITE_WS_URL=https://<api-domain>`. Rebuild after changing either value. For multiple frontend domains, list each exact origin in `CLIENT_URLS`.

## Service split

Run the React client as a Render Static Site and the Node API as a separate Render Web Service. MongoDB Atlas and Cloudinary are external managed services. Direct browser-to-Cloudinary uploads keep media traffic away from the API service; splitting the current API into more Render services would add network hops and operational overhead without evidence that a particular API domain needs independent scaling. Use Render CPU/memory and request metrics to decide whether later to split a measured hotspot such as background video processing.

## Performance follow-up

Use Render metrics and MongoDB Atlas query profiler before adding infrastructure. Check slow operations with `explain('executionStats')`; compare `totalDocsExamined` to `nReturned`, and confirm the new indexes are built after deployment. Keep response payloads paginated and avoid polling when Socket.IO is connected.

If multiple API instances still repeat expensive, read-only aggregates, use a shared Redis-compatible cache with short TTLs (for example, 30–60 seconds for trending topics). Cache keys must include relevant filters, invalidation must follow writes, and the cache must be optional with a database fallback. An in-process cache is not shared across Render instances and should not be used for correctness-sensitive data.

## Security follow-up required

The old `.env.example` contained a live-looking Cloudinary credential set. The tracked example has been replaced with placeholders, but removing a secret from the current file does not remove it from Git history. Revoke/rotate that Cloudinary API secret in Cloudinary and update the Render environment before deploying. Rotate any JWT/admin secrets that were ever used outside local development as well.

Password recovery is deliberately disabled with HTTP 501 until an email delivery provider and one-time, hashed, expiring reset tokens are implemented. The previous mock reset token was derived from a user ID and allowed account takeover.
