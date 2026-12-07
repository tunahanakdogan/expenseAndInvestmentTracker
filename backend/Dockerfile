# Backend imajı (Oracle Cloud Ampere = ARM64; temurin imajları ARM'ı da destekler).
FROM eclipse-temurin:25-jdk AS build
WORKDIR /src
COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN ./mvnw -B -q dependency:go-offline
COPY src src
# Testler CI'da (GitHub Actions) çalışır; imajda tekrar koşulmaz.
RUN ./mvnw -B -q package -DskipTests && cp target/*.jar app.jar

FROM eclipse-temurin:25-jre
RUN useradd --system --uid 10001 finans
WORKDIR /app
COPY --from=build /src/app.jar app.jar
USER finans
EXPOSE 8080
# Fiyat günü ve zamanlanmış işler Europe/Istanbul'a göre (kod da bunu kullanır); log saatleri okunur olsun.
ENV TZ=Europe/Istanbul
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "/app/app.jar"]
