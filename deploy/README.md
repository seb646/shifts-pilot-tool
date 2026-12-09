# Deploying the SHIFTS Tool

The server runs the images that GitHub Actions publishes when tests pass on `main`
(`ci.yml`, publish job):

- `ghcr.io/seb646/shifts-web`: the app server (migrations run automatically on start)
- `ghcr.io/seb646/shifts-tools`: the same code with full dependencies, for one-off scripts

Both are tagged `latest` and `sha-<commit>`. The stack is the app, Postgres with pgvector,
RustFS for storage and Caddy for HTTPS. There is no ingest service: the library is parsed and
embedded on a development machine and restored onto the server.

## First setup

On the server, as a non-root user in the `docker` group:

```sh
mkdir -p ~/shifts && cd ~/shifts
# copy in deploy/docker-compose.prod.yml (as docker-compose.yml), deploy/Caddyfile and
# deploy/.env.example (as .env); set the domain in Caddyfile and fill in .env
chmod 600 .env
docker login ghcr.io -u <github-username>   # password: a classic token with read:packages
docker compose config >/dev/null && echo ok
```

Point the domain's A record at the server, then:

```sh
docker compose up -d
docker compose logs -f web       # wait for "Ready"; Ctrl+C to stop following
docker compose run --rm tools pnpm bucket
docker compose run --rm tools pnpm seed
docker compose run --rm tools pnpm seed:survey
docker compose run --rm tools pnpm seed:results
# Optional: a sample participant with a submitted response and an open withdrawal request
docker compose run --rm tools pnpm seed:sample
```

Sign in at `https://<domain>/admin` with `SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD`.

## Loading the library

On the development machine, with the local stack running:

```sh
docker compose exec web pnpm library:export --out library-export
rsync -av --progress web/library-export/ <user>@<server>:~/shifts/library-export/
```

On the server:

```sh
docker compose run --rm tools pnpm library:restore --from library-export
docker compose run --rm tools pnpm library:retrieval-test   # optional check
```

The server's `COHERE_EMBED_MODEL` must match the export. The export holds copyrighted PDFs:
delete `~/shifts/library-export` once the restore is checked, and never commit it.

## Updating

Push to `main`, wait for CI to pass, then on the server:

```sh
cd ~/shifts
docker compose pull web tools && docker compose up -d web
```

To roll back, set `IMAGE_TAG=sha-<earlier commit>` in `.env` and run the same commands.

## Backups

```sh
docker compose exec -T postgres pg_dump -U shifts -Fc shifts > shifts-$(date +%F).dump
```

Run it nightly from cron and copy the dumps off the server. Library PDFs can always be
restored again from an export, so the database is what matters.
