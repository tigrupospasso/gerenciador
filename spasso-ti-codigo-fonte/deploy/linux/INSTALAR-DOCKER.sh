#!/usr/bin/env bash
set -euo pipefail
[[ ${EUID} -eq 0 ]] || { echo 'Execute: sudo bash deploy/linux/INSTALAR-DOCKER.sh'; exit 1; }
source /etc/os-release
[[ ${ID:-} == ubuntu ]] || { echo 'Este instalador usa o repositorio oficial para Ubuntu.'; exit 1; }
if command -v docker >/dev/null && docker compose version >/dev/null 2>&1; then echo 'Docker e Compose ja estao disponiveis.'; exit 0; fi
if dpkg-query -W -f='${Status}' docker.io 2>/dev/null | grep -q 'install ok installed'; then echo 'Existe Docker da distribuicao. Resolva a instalacao existente antes de substituir pacotes.'; exit 1; fi
apt-get update
apt-get install -y ca-certificates curl git openssl
install -m 0755 -d /etc/apt/keyrings
curl --fail --silent --show-error --location https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
cat > /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: ${UBUNTU_CODENAME:-$VERSION_CODENAME}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
docker compose version
echo 'Docker instalado. Nenhum usuario foi adicionado automaticamente ao grupo docker.'
