# Deploy ReachInbox with Docker Compose on Azure

This setup runs the backend on an Azure Linux VM with Docker Compose. The frontend remains on Vercel. Compose runs the existing API, worker, email queue, Redis, and Elasticsearch services. PostgreSQL remains an external database such as the existing Neon project.

## 1. Prepare the Azure VM

Create a Linux VM with enough memory for the services. Elasticsearch alone is configured with a 1 GB heap, so allocate at least 4 GB RAM for a small deployment. Install Docker Engine with the Compose plugin, clone the repository, and open only the public ports you intend to serve. Put HTTPS in front of the frontend and API with a reverse proxy such as Caddy or Nginx; do not expose Redis or Elasticsearch publicly.

The Compose file binds the API, Redis, and Elasticsearch host ports to `127.0.0.1`. Configure the VM's HTTPS reverse proxy to forward the API hostname to `http://127.0.0.1:3000`. The frontend remains on Vercel.

## 2. Configure environment

Create the repository root `.env` from `backend/.env.example` and fill in production values. Protect the file on the VM (for example, `chmod 600 .env`) and never commit it.

Required production values include:

- `DATABASE_URL`: production PostgreSQL connection string.
- `DIRECT_URL`: direct PostgreSQL connection string used only by the migration container.
- `NEON_AUTH_JWKS_URL`: Neon Auth JWKS endpoint.
- `SMTP_CREDENTIAL_ENCRYPTION_KEY`: the existing 64-character hexadecimal key. Keep it stable or stored SMTP credentials will no longer decrypt.
- `CORS_ORIGINS`: exact browser frontend origin, e.g. `https://app.example.com`.
- `FRONTEND_URL`: public frontend origin for Slack integration redirects.
- `ADMIN_EMAILS`: comma-separated verified Neon Auth admin emails if the queue monitor is enabled.

Compose supplies the internal Redis and Elasticsearch URLs to the API and worker automatically. If using external Redis or Elasticsearch instead, update the service environment overrides in `docker-compose.yml` and remove the corresponding local service dependency. Use TLS and credentials for externally hosted services.

The `.env` file may also contain Slack OAuth settings and Bull Board credentials when those integrations are enabled. Store all production credentials securely and do not paste them into source files.

In Vercel, set `NEXT_PUBLIC_API_URL` to the backend's public HTTPS origin (for example, `https://api.example.com`) and redeploy the frontend. Set `CORS_ORIGINS` on the backend to the Vercel site origin (for example, `https://your-app.vercel.app` or your custom domain). Add the same frontend origin to Neon Auth's trusted domains. The API must be reachable over HTTPS from users' browsers.

## Optional: use Azure Container Registry

ACR is a good option when you want to build the backend image in CI or on your workstation and let the Azure VM pull versioned images. Build and push both Dockerfile targets:

```bash
docker build --target runtime -t <registry>.azurecr.io/reachinbox-backend:<tag> ./backend
docker build --target migration -t <registry>.azurecr.io/reachinbox-migrations:<tag> ./backend
docker push <registry>.azurecr.io/reachinbox-backend:<tag>
docker push <registry>.azurecr.io/reachinbox-migrations:<tag>
```

Grant the VM pull access. Then use the runtime image for both `backend` and `worker`, and the migration image for `migrate`, replacing each service's `build:` section with the corresponding `image:` tag. API and worker must use the same runtime tag. For a simple setup, the VM can instead build locally from the checked-out repository using `docker compose build`.

## 3. Run migrations once

From the repository root, build and run the one-off migration container before starting or updating the application:

```bash
docker compose build migrate
docker compose run --rm migrate
```

The migration service uses `DIRECT_URL`. It is separate from the long-running API and worker so multiple replicas never race to run migrations at startup.

## 4. Start the application

Build and start the stack:

```bash
docker compose up -d --build
docker compose ps
```

The API and worker use the same backend image and the existing `email-queue`. The worker remains a separate process and is not published on a host port. The worker concurrency defaults to the existing value of 5; configure `WORKER_CONCURRENCY` in `.env` if needed.

Check startup logs and API readiness:

```bash
docker compose logs -f backend worker
curl --fail http://localhost:3000/health/ready
```

The readiness endpoint checks PostgreSQL and Redis. Elasticsearch initialization errors are logged while the API stays online; search features require a healthy Elasticsearch service. Confirm the Queue Monitor reports a live worker heartbeat before relying on scheduled delivery.

## 5. Updating and operating

Pull the desired source revision, then run the migration step and rebuild/recreate services:

```bash
docker compose build
docker compose run --rm migrate
docker compose up -d
```

View logs with `docker compose logs -f backend worker`. Redis and Elasticsearch data persist in named volumes. Back up these volumes and the external PostgreSQL database. Do not use `docker compose down -v` for routine maintenance because it deletes queue and search data.

Ensure the Vercel frontend's public API URL and the backend `CORS_ORIGINS` agree with the HTTPS domains. Also add the frontend domain to Neon Auth trusted domains. Keep the API, PostgreSQL, Redis, Elasticsearch, and worker administration surfaces restricted to trusted access.
