# Docker Setup

Run the API Gateway (`5000`), microservices (`role-service:8001`, `auth-service:8002`, `user-service:8003`, `leads-service:8004`, `logs-service:8005`), MongoDB, and Nginx:

```bash
docker compose -f docker/docker-compose.yml up --build -d
```

Stop containers:

```bash
docker compose -f docker/docker-compose.yml down
```
