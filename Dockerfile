FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY dist ./dist
COPY server/index.js ./server/
COPY netlify/functions/recipe.js netlify/functions/product.js netlify/functions/instacart.js ./netlify/functions/
COPY src/lib/product.js ./src/lib/
USER node
CMD ["node", "server/index.js"]
