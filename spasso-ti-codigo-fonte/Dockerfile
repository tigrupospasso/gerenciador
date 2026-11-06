FROM mcr.microsoft.com/dotnet/sdk:10.0 AS windows-build
WORKDIR /src
COPY agent ./agent
RUN dotnet publish agent/AssetTrack.Agent -c Release -r win-x64 --self-contained false -p:EnableWindowsTargeting=true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -o /payload --configfile agent/NuGet.Config \
 && dotnet publish agent/SpassoTI.Service -c Release -r win-x64 --self-contained false -p:EnableWindowsTargeting=true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -o /payload/service --configfile agent/NuGet.Config \
 && dotnet build agent/SpassoTI.Bootstrapper -c Release -p:PayloadDirectory=/payload -p:PayloadZip=/tmp/spasso-payload.zip -o /setup --configfile agent/NuGet.Config

FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY web ./web
COPY --from=windows-build /setup/SpassoTI.Setup.exe ./downloads/SpassoTI.Setup.exe
USER node
EXPOSE 3000
CMD ["node", "server/index.mjs"]
