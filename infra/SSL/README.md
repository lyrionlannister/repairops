# Certbot para los dominios de RepairOps (DNS-01, detrás del túnel de Cloudflare)

Una sola instancia sirve ambos países. Los dominios raíz (`repairops.com.co` y `repairops.com.mx`) sirven las landings estáticas; `www` redirige al dominio raíz; `app.repairops.com.co` y `app.repairops.com.mx` sirven el cliente. `app.kaltrafix.mx` se mantiene temporalmente como ruta de regreso hasta verificar el origen de RepairOps; no modificar el dominio raíz de Kaltrafix.

Los hostnames entran por el tunel cloudflared, no por el puerto 80 del host, así que el challenge HTTP-01 clásico no sirve. Se usa DNS-01 con el plugin de Cloudflare: certbot crea un registro TXT temporal en la zona vía API, sin exponer ningún puerto nuevo.

## Alta inicial (una sola vez)

1. Crear el token en Cloudflare: dash.cloudflare.com → perfil → API Tokens → Create Token → plantilla "Edit zone DNS", scope solo a las zonas `repairops.com.co` y `repairops.com.mx` (un solo token con las dos zonas: `cloudflare.ini` lleva un único token).
2. `cp infra/SSL/cloudflare.ini.example infra/SSL/cloudflare.ini` y pegar el token en `dns_cloudflare_api_token`. Hacerlo antes de cualquier `podman compose up` que incluya `certbot`: el bind mount de un archivo que no existe crea una carpeta vacía con ese nombre en vez de fallar.
3. Emitir un certificado para cada hostname (cada uno queda en `/etc/letsencrypt/live/<dominio>/`):

   ```bash
   podman compose run --rm --entrypoint "certbot certonly --dns-cloudflare --dns-cloudflare-credentials /etc/letsencrypt/cloudflare.ini --dns-cloudflare-propagation-seconds 30 -d repairops.com.co -d www.repairops.com.co --email TU_EMAIL --agree-tos --non-interactive" certbot
   podman compose run --rm --entrypoint "certbot certonly --dns-cloudflare --dns-cloudflare-credentials /etc/letsencrypt/cloudflare.ini --dns-cloudflare-propagation-seconds 30 -d repairops.com.mx -d www.repairops.com.mx --email TU_EMAIL --agree-tos --non-interactive" certbot
   podman compose run --rm --entrypoint "certbot certonly --dns-cloudflare --dns-cloudflare-credentials /etc/letsencrypt/cloudflare.ini --dns-cloudflare-propagation-seconds 30 -d app.repairops.com.co --email TU_EMAIL --agree-tos --non-interactive" certbot
   podman compose run --rm --entrypoint "certbot certonly --dns-cloudflare --dns-cloudflare-credentials /etc/letsencrypt/cloudflare.ini --dns-cloudflare-propagation-seconds 30 -d app.repairops.com.mx --email TU_EMAIL --agree-tos --non-interactive" certbot
   ```

4. Construir las landings para ambos países antes de iniciar nginx:

   ```bash
   cd repair-landing
   PUBLIC_COUNTRY=MX pnpm exec astro build --outDir dist-mx
   PUBLIC_COUNTRY=CO pnpm exec astro build --outDir dist-co
   cd ..
   ```

5. Levantar certbot (ahora sí con el loop de renovación por defecto) y recargar nginx para que monte el volumen `certbot_certs` y tome `infra/nginx/conf.d/prod-tunnel.conf` y `landing.conf` (cada `server_name` debe apuntar al certificado de su propio dominio):

   ```bash
   podman compose up -d certbot
   podman compose up -d --force-recreate nginx
   ```

## Cloudflare: ingress del tunel

En Zero Trust → Networks → Tunnels → repairops → Public Hostname, los siete hostnames (`repairops.com.co`, `www.repairops.com.co`, `repairops.com.mx`, `www.repairops.com.mx`, `app.repairops.com.co`, `app.repairops.com.mx` y `app.kaltrafix.mx`) tienen que apuntar a `https://nginx:443` (no `http://nginx:80`), con "No TLS Verify" apagado — los certificados de Let's Encrypt son de una CA pública, cloudflared los valida solo. Al añadir cada Public Hostname, Cloudflare crea el DNS para el túnel. Mantener `app.kaltrafix.mx` hasta que los dominios RepairOps pasen la verificación end-to-end.

## Renovación

El servicio `certbot` del compose corre `certbot renew --quiet` cada 12h con el mismo plugin DNS, sin intervención manual mientras el token no se revoque.
