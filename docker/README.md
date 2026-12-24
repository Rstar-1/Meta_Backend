# Docker Setup

Run the API Gateway (`5000`), all 16 microservices (`8001`–`8019`), and Nginx (`80`) against your MongoDB Atlas URI in `env/prod.env`:

```bash
cp env/prod.env.example env/prod.env
# Edit env/prod.env with your MongoDB Atlas DATABASE, JWT secrets, and domain URLs
docker compose -f docker/docker-compose.yml up --build -d
```

To use a local MongoDB container instead of MongoDB Atlas (set `DATABASE=mongodb://mongo:27017/genericview` in your env file):

```bash
ENV_FILE=../env/dev.env docker compose -f docker/docker-compose.yml --profile local-db up --build -d
```

Stop containers:

```bash
docker compose -f docker/docker-compose.yml down
```
