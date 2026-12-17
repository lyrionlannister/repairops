# Certificados de origen Cloudflare para RepairOps

Una instancia de nginx sirve ambos países: los dominios raíz entregan las landings, `www` redirige al dominio raíz y `app.` sirve el cliente y la API. HTTPS termina en Cloudflare y el túnel se conecta a nginx por HTTPS.

## Generar certificados

En Cloudflare → SSL/TLS → Origin Server → Create Certificate, genera un certificado por zona con RSA 2048 y estos hostnames:

- `repairops.com.mx` y `*.repairops.com.mx`
- `repairops.com.co` y `*.repairops.com.co`

Guarda cada certificado y su clave privada localmente en estas rutas, sin subirlos al repositorio:

- `infra/nginx/certs/cloudflare/repairops.com.mx/fullchain.pem`
- `infra/nginx/certs/cloudflare/repairops.com.mx/privkey.pem`
- `infra/nginx/certs/cloudflare/repairops.com.co/fullchain.pem`
- `infra/nginx/certs/cloudflare/repairops.com.co/privkey.pem`

La carpeta `infra/nginx/certs` está excluida de Git. No compartas ni registres las claves privadas.

## Public Hostnames del túnel

En Zero Trust → Networks → Tunnels → `repairops` → Public Hostname, configura los seis hostnames de RepairOps para usar `https://nginx:443`. Activa **No TLS Verify** en las opciones TLS del origen: Cloudflare Origin CA no es una CA pública que `cloudflared` confíe por defecto.

En `app.repairops.com.mx` y `app.repairops.com.co`, no sobrescribas el Host header con el dominio de otro servicio; si lo configuras, debe coincidir con el hostname público correspondiente. No mantengas una ruta `app.kaltrafix.mx`; la raíz `kaltrafix.mx` es independiente y no se modifica.

## Aplicar y verificar

Cuando estén guardados los cuatro archivos, recrea nginx:

```bash
podman compose up -d --force-recreate nginx
podman compose ps nginx api
```
