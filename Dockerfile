# Build stage
# Force linux/amd64 platform for AWS EC2 compatibility
FROM --platform=linux/amd64 node:20-alpine AS builder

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
FROM --platform=linux/amd64 node:20-alpine AS production

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install production dependencies only
RUN npm ci --omit=dev

# Copy built files from builder stage
COPY --from=builder /app/dist ./dist

# Copy .env file (environment variables baked into image)
# env.ts uses path.resolve(__dirname, '..', '.env') which resolves to /app/.env from /app/dist/
COPY .env ./.env

# Expose port
EXPOSE 9091

# Set environment variable for port
ENV PORT=9091

# Run the application
CMD ["node", "dist/index.js"]
