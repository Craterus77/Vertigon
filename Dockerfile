# Production image for Google Cloud Run.
# Stage 1 installs all dependencies, builds the Vite client into dist/
# and compiles server.ts into server.js, so production does not need tsx.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# Stage 2 is the slim runtime image.
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
# Cloud Run sets PORT (default 8080); server.ts reads it.
ENV PORT=8080
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server.js ./server.js
# server.js reads the Firebase project ID and Firestore database ID from this file at startup.
COPY --from=build /app/firebase-applet-config.json ./
USER node
EXPOSE 8080
CMD ["node", "server.js"]
