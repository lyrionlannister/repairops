FROM docker.io/library/redis:7-alpine

EXPOSE 6379

# ACL acotado a lo que la app y n8n usan (antes +@all con ~* &*, OWASP A2):
# - Claves solo con los prefijos reales del codigo: colas BullMQ
#   (repairops-bull:*), import-staging, buffer de n8n, human_mode, presence,
#   wa_binding, dashboard y el lock de retencion de chats.
# - Sin comandos @dangerous ni @admin (FLUSHALL, CONFIG, ACL, SHUTDOWN...).
# - Excepciones puntuales que BullMQ/ioredis necesitan para conectar y
#   cargar sus scripts Lua: INFO (ready-check de ioredis), CLIENT
#   SETNAME/SETINFO (nombre de conexion) y SCRIPT LOAD/EXISTS.
CMD ["sh", "-c", "printf 'user %s on >%s ~repairops-bull:* ~import_staging:* ~buffer:* ~human_mode:* ~presence:* ~wa_binding:* ~dashboard:* ~chat_retention_lock &repairops-bull:* +@all -@dangerous -@admin +info +client|setname +client|setinfo +script|load +script|exists\\nuser default off\\n' \"$REDIS_USER\" \"$REDIS_PASSWORD\" > /tmp/users.acl && redis-server --appendonly yes --aclfile /tmp/users.acl"]
