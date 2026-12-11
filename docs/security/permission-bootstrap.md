# ANGUS — Bootstrap des permissions

## Règle de sécurité

Aucune route HTTP publique ne doit attribuer de permissions.
Un utilisateur ne peut jamais s'accorder ses propres droits.

## Premier accès

L'attribution est réalisée manuellement par le propriétaire
du compte Cloudflare, dans la console D1 de `angus-permissions`.

1. Authentifier l'utilisateur avec Firebase.
2. Récupérer son UID exact dans Firebase > Authentication > Users.
3. Ouvrir Cloudflare > D1 > angus-permissions > Console.
4. Remplacer le marqueur ci-dessous par son UID exact.
5. Exécuter cette requête :

```sql
INSERT INTO user_permissions (id, user_id, permission, granted_by)
SELECT lower(hex(randomblob(16))),
       'REMPLACER_PAR_UID_FIREBASE',
       'read',
       'cloudflare-dashboard:manual-bootstrap'
WHERE NOT EXISTS (
  SELECT 1 FROM user_permissions
  WHERE user_id = 'REMPLACER_PAR_UID_FIREBASE'
    AND permission = 'read'
    AND revoked_at IS NULL
);
SELECT user_id, permission, granted_at, granted_by
FROM user_permissions
WHERE user_id = 'REMPLACER_PAR_UID_FIREBASE'
  AND revoked_at IS NULL;
UPDATE user_permissions
SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE user_id = 'REMPLACER_PAR_UID_FIREBASE'
  AND permission = 'read'
  AND revoked_at IS NULL;

