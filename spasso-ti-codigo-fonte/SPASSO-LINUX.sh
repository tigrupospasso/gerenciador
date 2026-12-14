#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$(readlink -f -- "$0")")"
root_dir=$PWD
env_file=$root_dir/deploy/linux/.env
compose_file=$root_dir/deploy/linux/compose.yaml
[[ ${EUID} -eq 0 ]] || { echo 'Execute com sudo, por exemplo: sudo bash SPASSO-LINUX.sh configurar'; exit 1; }
umask 077
dc() { docker compose --env-file "$env_file" -f "$compose_file" "$@"; }
load_config() { [[ -f $env_file ]] || { echo 'Execute primeiro: sudo bash SPASSO-LINUX.sh configurar'; exit 1; }; set -a; source "$env_file"; set +a; }
case "${1:-ajuda}" in
 configurar)
  if [[ -f $env_file ]]; then echo 'Configuracao existente preservada. Edite deploy/linux/.env com sudo nano se necessario.'; exit 0; fi
  read -r -p 'Endereco HTTPS fixo do portal (ex.: https://ti.seudominio.com.br): ' origin
  [[ $origin =~ ^https://([a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?)$ ]] || { echo 'Informe somente https:// e o nome DNS, sem caminho, porta ou barra final.'; exit 1; }
  domain=${BASH_REMATCH[1]}
  read -r -p 'Email do primeiro administrador [admti@spasso.com.br]: ' admin_email
  admin_email=${admin_email:-admti@spasso.com.br}
  [[ $admin_email =~ ^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$ ]] || { echo 'Email invalido.'; exit 1; }
  echo 'Modo recomendado: Cloudflare Tunnel, sem liberar portas no roteador.'
  read -r -p 'Modo [tunnel/direct] (padrao tunnel): ' mode
  mode=${mode:-tunnel}; [[ $mode == tunnel || $mode == direct ]] || exit 1
  tunnel_token=''
  if [[ $mode == tunnel ]]; then read -r -s -p 'Token do Cloudflare Tunnel (nao sera exibido): ' tunnel_token; echo; [[ $tunnel_token =~ ^[a-zA-Z0-9_+/=-]{40,2048}$ ]] || { echo 'Token invalido. Copie apenas o token, sem o comando docker.'; exit 1; }; fi
  admin_password=$(openssl rand -hex 16)
  postgres_password=$(openssl rand -hex 24)
  remote_key=$(openssl rand -base64 32 | tr -d '\n')
  {
   printf 'PUBLIC_ORIGIN=%s\nDOMAIN=%s\nADMIN_EMAIL=%s\nADMIN_PASSWORD=%s\nPOSTGRES_PASSWORD=%s\nREMOTE_ACCESS_KEY=%s\nTUNNEL_TOKEN=%s\nCOMPOSE_PROFILES=%s\n' "$origin" "$domain" "$admin_email" "$admin_password" "$postgres_password" "$remote_key" "$tunnel_token" "$mode"
  } > "$env_file"
  chmod 600 "$env_file"
  printf 'Portal: %s\nEmail: %s\nSenha inicial: %s\n\nTroque a senha em Minha senha depois do primeiro acesso. Guarde este arquivo em local seguro.\n' "$origin" "$admin_email" "$admin_password" > "$root_dir/deploy/linux/CREDENCIAIS-LOCAL.txt"
  chmod 600 "$root_dir/deploy/linux/CREDENCIAIS-LOCAL.txt"
  echo 'Configuracao criada. Leia a senha com: sudo cat deploy/linux/CREDENCIAIS-LOCAL.txt'
  echo 'Agora execute: sudo bash SPASSO-LINUX.sh iniciar'
  ;;
 iniciar|atualizar)
  load_config
  docker compose version >/dev/null
  dc up -d --build --wait --wait-timeout 900
  echo "Servicos iniciados. Acesse: $PUBLIC_ORIGIN"
  echo 'Confira o acesso externo antes de instalar os agentes nas outras unidades.'
  ;;
 status) load_config; dc ps ;;
 logs) load_config; dc logs --tail=100 app ;;
 parar) load_config; dc stop; echo 'Servicos parados. Volumes e banco preservados.' ;;
 backup)
  load_config
  backup_dir=$root_dir/backups/$(date -u +%Y%m%d-%H%M%S)
  mkdir -p -- "$backup_dir"; chmod 700 "$backup_dir"
  dc exec -T db pg_dump -U assettrack -d assettrack -Fc > "$backup_dir/database.dump"
  cp -- "$env_file" "$backup_dir/config.env"
  chmod 600 "$backup_dir/"*
  echo "Backup privado criado em: $backup_dir"
  echo 'Copie esse diretorio para outro disco seguro. Ele inclui as chaves do sistema.'
  ;;
 *) printf 'Uso: sudo bash SPASSO-LINUX.sh configurar|iniciar|status|logs|backup|atualizar|parar\n' ;;
esac
