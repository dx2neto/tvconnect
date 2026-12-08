FROM node:22-alpine
WORKDIR /app
COPY connect.js ./
COPY public ./public
ENV PORT=8080
EXPOSE 8080
USER node
CMD ["node", "connect.js"]
