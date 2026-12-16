# Veille interne — Zénitude Narbonne-Centre

Site en français, responsive et consultable sans compte. Le site est **public et en lecture seule** : toute information publiée dans la base pourra être vue par n’importe qui. Les formulaires d’ajout, de modification et de suppression, ainsi que le bouton de collecte manuelle, ne sont pas disponibles sur le site.

Les informations affichées restent brutes : titre, extrait court, auteur, source, date et lien. Le site ne crée aucun résumé, avis ou recommandation. Les notes ne sont totalisées que lorsqu’elles sont toutes saisies. Aucune source, information ou note fictive n’est ajoutée.

## Accéder au site

GitHub Pages héberge l’interface, mais pas les données. Le site s’ouvre sans authentification et affiche un état vide tant que le propriétaire n’a pas préparé le stockage Supabase.

1. Le propriétaire crée un projet sur [Supabase](https://supabase.com/dashboard), de préférence dans une région européenne.
2. Dans **SQL Editor**, il exécute le contenu complet de `supabase/schema.sql`. Le schéma crée la base et autorise la lecture publique uniquement pour l’espace « Veille Zénitude Narbonne-Centre ». Les données de veille, concurrents, axes et décisions de cet espace seront donc publiques.
3. Dans **Project Settings → API**, il copie l’URL du projet et la clé publique **anon/publishable** (jamais `service_role`).
4. Sur le site, il clique sur **Configurer les données** et saisit ces deux valeurs. Elles sont enregistrées dans le navigateur utilisé, pas dans le dépôt. Chaque appareil ou navigateur doit être configuré séparément. La configuration ne crée pas de compte.

Les permissions de lecture publique ne donnent pas au navigateur le droit d’ajouter, modifier ou supprimer les données. Les colonnes d’e-mail, de créateur et de détails d’erreur ne sont pas exposées au site public. Ne placez toutefois dans cette base aucune information confidentielle ou donnée personnelle qui ne devrait pas être publique.

## Gérer les données et la collecte

Il n’existe plus d’interface d’administration sur le site. Le propriétaire gère les lignes dans Supabase **Table Editor** ou configure les secrets et sources utilisés par le collecteur. Le collecteur ne lit que les flux RSS/Atom autorisés par leurs éditeurs; il ne contourne aucun blocage et n’aspire pas les réseaux sociaux. Vérifiez les droits d’auteur et conditions d’utilisation avant de configurer une source.

La collecte utilise `.github/workflows/collect.yml` et demande les secrets Actions `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY`. Les e-mails sont facultatifs et demandent aussi `RESEND_API_KEY` et `RESEND_FROM_EMAIL`. Ces secrets restent dans GitHub Actions et ne doivent jamais être copiés dans les réglages du site.

Pour lancer une collecte, le propriétaire utilise **GitHub → Actions → Collecte de veille RSS → Run workflow**. Le déclenchement programmé est configuré dans le workflow, mais GitHub ne lance les workflows programmés que depuis la branche par défaut du dépôt; ils peuvent aussi être retardés. Comme la publication actuelle utilise une branche dédiée, la collecte programmée ne fonctionnera que si le workflow est également présent sur la branche par défaut. GitHub Pages et le navigateur ne collectent rien en arrière-plan.

Pour saisir manuellement une information ou ajouter un flux/concurrent, le propriétaire doit utiliser Supabase Table Editor. Le dépôt ne contient pas de données d’exemple. Lorsqu’un champ source est absent, l’application l’affiche comme **Non communiqué**.

## Publication GitHub Pages

Les fichiers du site sont à la racine du dépôt. Dans **Settings → Pages → Build and deployment**, choisissez **Deploy from a branch**, puis la branche `sebastien22222-site-veille-interne` et le dossier `/(root)`, et cliquez **Save**. L’adresse publiée est affichée sur la même page.

## Fonctions disponibles

- Tableau de bord, quatre veilles, saisie terrain (page informative en lecture seule), concurrents, axes, décisions, sources et archives.
- Filtres par date, pays, source, mot-clé, externalité, note et statut.
- Regroupement des titres identiques et indication des sources concordantes.
- Exports filtrés Excel `.xlsx` et impression PDF (choisir « Enregistrer au format PDF » dans le navigateur).
- État des sources sans exposer publiquement les détails techniques des erreurs.

Le site ne fournit pas de base de données, d’authentification, de collecte en arrière-plan ni d’envoi d’e-mails. Ces fonctions dépendent des services externes et de leur configuration par le propriétaire. Le client Supabase et la bibliothèque d’export Excel sont chargés depuis des CDN publics.
