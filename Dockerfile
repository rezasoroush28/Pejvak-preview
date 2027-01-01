FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /source
COPY Directory.Build.props ./
COPY src/Pejvak.Business/*.csproj src/Pejvak.Business/
COPY src/Pejvak.Crm/*.csproj src/Pejvak.Crm/
COPY src/Pejvak.Storage/*.csproj src/Pejvak.Storage/
COPY src/Pejvak.Web/*.csproj src/Pejvak.Web/
RUN dotnet restore src/Pejvak.Web
COPY src/ src/
COPY assets/ assets/
COPY instruments/ instruments/
COPY magazine/ magazine/
COPY *.css *.js index.html ./
RUN dotnet publish src/Pejvak.Web -c Release --no-restore -o /out -p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /out/ ./
RUN mkdir /data && chown app:app /data
ENV DataRoot=/data ASPNETCORE_HTTP_PORTS=8080
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "Pejvak.Web.dll"]
