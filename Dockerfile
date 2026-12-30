FROM node:24-bookworm-slim
WORKDIR /app
COPY backend ./backend
COPY frontend ./frontend
RUN mkdir /app/data && chown node:node /app/data
USER node
ENV HOST=0.0.0.0 PORT=3000
CMD ["node","backend/server.cjs"]
