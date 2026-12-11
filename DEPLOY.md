# Deploying Vert to Google Cloud Run

The app runs as one container: Express serves the built React client from `dist/` and the Gemini proxy at `/api/analyze-stem`. The Dockerfile builds the client, compiles `server.ts` to `server.js` with esbuild, and ships only the three runtime packages (express, @google/genai, dotenv). Production does not use tsx.

## Prerequisites

- Google Cloud CLI (`gcloud`) installed and signed in: `gcloud auth login`
- The Google Cloud project behind the Firebase app. Its ID is the `projectId` in `firebase-applet-config.json`.
- Billing enabled on that project.

```sh
PROJECT_ID=gen-lang-client-0852974266
REGION=australia-southeast1        # Sydney, closest to Queensland users
SERVICE=vert

gcloud config set project $PROJECT_ID
gcloud services enable run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com secretmanager.googleapis.com
```

## 1. Store GEMINI_API_KEY in Secret Manager

Keep the key out of the image and out of plain environment variables.

```sh
printf '%s' 'YOUR_GEMINI_API_KEY' | gcloud secrets create gemini-api-key --data-file=-
```

To rotate it later: `printf '%s' 'NEW_KEY' | gcloud secrets versions add gemini-api-key --data-file=-`, then redeploy (or deploy a new revision) so the service picks up `latest`.

Give the Cloud Run runtime service account read access to the secret, and read access to Firestore. The server uses Firestore to check `admins/{uid}` and `members/{uid}` before it allows an analysis. By default the runtime account is the Compute Engine default service account:

```sh
PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

gcloud secrets add-iam-policy-binding gemini-api-key \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/secretmanager.secretAccessor"

gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/datastore.viewer"
```

## 2. Deploy

From the repository root:

```sh
gcloud run deploy $SERVICE \
  --source . \
  --region $REGION \
  --allow-unauthenticated \
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest \
  --set-env-vars "^@^ADMIN_EMAILS=you@example.com" \
  --memory 512Mi
```

The other settings in `.env.example` have sensible defaults: `REQUIRE_APPROVED_MEMBER` (true), `ANALYZE_RATE_PER_MINUTE` (10), `ANALYZE_RATE_PER_DAY` (200), `API_RATE_PER_IP_15_MIN` (300), `MAX_IMAGE_BYTES` (6 MB) and `GEMINI_TIMEOUT_MS` (60000). Override any of them with `--set-env-vars` or `--update-env-vars`. The `^@^` prefix changes the list separator so that a comma-separated `ADMIN_EMAILS` value works.

The rate limits are held in memory in each container instance. If Cloud Run scales to several instances, each one keeps its own count, so the real limit rises with the instance count. Add `--max-instances 2` (or similar) if you want a firm cap.

`--source .` sends the folder to Cloud Build, which builds the Dockerfile. When it finishes, gcloud prints the service URL (ending in `.run.app`).

Check it:

```sh
curl https://YOUR-SERVICE-URL/api/health
# expect "geminiConfigured": true
```

## 3. Add the host to Firebase Auth authorised domains

Sign-in will fail with `auth/unauthorized-domain` until the new host is allowed.

1. Open the Firebase console for the project, then Authentication, Settings, Authorised domains.
2. Click Add domain and enter the Cloud Run host without `https://`, for example `vert-abc123-ts.a.run.app`.
3. If you later map a custom domain (for example `vert.example.com.au`), add that too.

Google sign-in uses a popup through `authDomain` (`<project>.firebaseapp.com`), so the OAuth client in Google Cloud does not need changes for the popup flow.

## Custom domain (optional)

Cloud Run's built-in domain mapping is in preview and only offered in some regions, so check Google's current list for `australia-southeast1` first. The supported alternatives are a global external Application Load Balancer in front of the service, or Firebase Hosting with a rewrite to the Cloud Run service. Add the final domain to Firebase authorised domains either way.

## Local checks

```sh
npm install
npm run build      # client into dist/, server into server.js
npm start          # NODE_ENV=production node server.js on PORT (default 3000)
docker build -t vert . && docker run -p 8080:8080 -e GEMINI_API_KEY=... vert
```

## Known risks before going public

- Set a budget alert on the Google Cloud project as a backstop on Gemini spend.
- Firestore rules are not deployed by this container. Review `firestore.rules` and deploy them separately with the Firebase CLI.
