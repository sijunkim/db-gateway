# Build stage
# Force linux/amd64 platform for AWS EC2 compatibility
FROM --platform=linux/amd64 node:22-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install all dependencies (including devDependencies for build)
RUN npm ci

# Copy source files
COPY tsconfig.json ./
COPY src ./src

# Build TypeScript
RUN npm run build

# Production stage
FROM --platform=linux/amd64 node:22-alpine AS production

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install production dependencies only
RUN npm ci --omit=dev

# Copy built files from builder stage
COPY --from=builder /app/dist ./dist

# No .env in the image: it holds connection strings with passwords, and anything
# COPY'd stays in a layer for whoever can pull the image. Pass settings at run time:
#   docker run --env-file .env -p 9091:9091 <image>

# Drop root before running.
USER node

# Expose port
EXPOSE 9091

# Set environment variable for port
ENV PORT=9091

# Run the application
CMD ["node", "dist/index.js"]
