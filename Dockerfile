FROM node:24-bookworm-slim AS frontend
WORKDIR /proyecto/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM maven:3.9-eclipse-temurin-21 AS maven

FROM eclipse-temurin:25-jdk-noble AS backend
COPY --from=maven /usr/share/maven /usr/share/maven
WORKDIR /proyecto/backend
COPY backend/pom.xml ./
RUN /usr/share/maven/bin/mvn -B -ntp dependency:go-offline
COPY backend/src ./src
COPY --from=frontend /proyecto/frontend/dist /proyecto/frontend/dist
RUN /usr/share/maven/bin/mvn -B -ntp -Pweb -Dmaven.test.skip=true package

FROM eclipse-temurin:25-jre-noble
WORKDIR /app
RUN install -d -o 10001 -g 10001 /data
COPY --from=backend /proyecto/backend/target/triurg.jar ./triurg.jar
ENV TRIURG_DB_URL=jdbc:h2:file:/data/triurg
ENV TRIURG_SERVER_ADDRESS=0.0.0.0
EXPOSE 8080
USER 10001:10001
ENTRYPOINT ["java", "-jar", "/app/triurg.jar"]
