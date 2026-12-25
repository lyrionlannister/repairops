# Fijado por versión + digest (OWASP M9). El entrypoint oficial baja
# privilegios al usuario redis.
FROM docker.io/library/redis:7.4.12-alpine3.22@sha256:7f7d30b7fdd09467bac58198a1f166dd69789d348d4fe859cccb20e0cf287fbe

EXPOSE 6379

# ACL acotado a lo que la app y n8n usan (antes +@all con ~* &*, OWASP A2):
# - Claves solo con los prefijos reales del codigo: colas BullMQ
#   (repairops-bull:*), import-staging, buffer de n8n, human_mode, presence,
#   wa_binding, dashboard, el rate limit de auth (repairops:ratelimit:*) y
#   los locks de retencion de chats y del ciclo de cobro de Wompi.
# - Sin comandos @dangerous ni @admin (FLUSHALL, CONFIG, ACL, SHUTDOWN...).
# - Excepciones puntuales que BullMQ/ioredis necesitan para conectar y
#   cargar sus scripts Lua: INFO (ready-check de ioredis), CLIENT
#   SETNAME/SETINFO (nombre de conexion) y SCRIPT LOAD/EXISTS.
# - default sigue off (nadie puede autenticarse con el), pero con permisos:
#   Redis recarga el AOF como default y, sin ellos, descarta al arrancar
#   toda transaccion MULTI/EXEC, incluidas las de las colas BullMQ.
CMD ["sh", "-c", "printf 'user %s on >%s ~repairops-bull:* ~import_staging:* ~buffer:* ~human_mode:* ~presence:* ~wa_binding:* ~dashboard:* ~repairops:ratelimit:* ~chat_retention_lock ~wompi_renewal_lock ~wompi_reconcile_lock &repairops-bull:* +@all -@dangerous -@admin +info +client|setname +client|setinfo +script|load +script|exists\\nuser default off ~* &* +@all\\n' \"$REDIS_USER\" \"$REDIS_PASSWORD\" > /tmp/users.acl && redis-server --appendonly yes --aclfile /tmp/users.acl"]
