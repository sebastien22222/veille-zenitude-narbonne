# Veille interne — Zénitude Narbonne-Centre

Site en français, responsive et publié comme fichiers statiques. Il conserve les champs bruts (titre, extrait, auteur, source, date et lien), calcule seulement la somme des cinq notes saisies par l’équipe et ne produit aucun résumé, analyse, avis ou recommandation.

Les nouveaux dépôts ne contiennent aucune source, information, note, concurrent, adresse e-mail ni compte d’équipe d’exemple. Une valeur inconnue est enregistrée comme **Non communiqué**. Les seules collectes automatiques sont celles des flux RSS/Atom ajoutés par l’équipe et autorisés par leurs éditeurs.

## Préparer le service (à faire une fois par le propriétaire)

Le site public ne contient aucune donnée secrète. Les comptes, données partagées et droits d’accès utilisent Supabase. Choisissez une région européenne disponible et vérifiez les limites et tarifs en vigueur avant de créer le projet.

1. Créez un projet sur [Supabase](https://supabase.com/dashboard). Dans **SQL Editor**, créez une requête, copiez le contenu de `supabase/schema.sql` depuis ce dépôt, puis cliquez sur **Run**. Cette étape crée l’espace vide, les tables et les règles qui isolent les données.
2. Dans les réglages **Authentication**, désactivez l’inscription publique (**Allow new users to sign up**). Dans **Authentication → Users**, créez le premier compte de l’équipe. Dans **Table Editor → workspaces**, copiez l’identifiant de la ligne `Veille Zénitude Narbonne-Centre`. Dans **Table Editor → workspace_members**, ajoutez une ligne avec cet identifiant, l’UUID du compte créé et le rôle `admin`. Pour chaque collègue, créez son compte puis ajoutez une ligne avec le rôle `member`. Ne créez pas de compte public en libre-service; imposez des mots de passe robustes et activez les protections supplémentaires proposées par Supabase.
3. Dans Supabase, ouvrez **Project Settings → API**. Gardez à portée l’URL du projet et la clé publique **anon/publishable**. Au premier accès au site, collez-les dans le formulaire de configuration. Cette clé publique est enregistrée dans le navigateur, jamais dans le dépôt. N’utilisez jamais la clé `service_role` dans le site.
4. Dans **Project Settings → General**, copiez la référence du projet (Project Ref). Dans les paramètres GitHub du dépôt, sous **Settings → Secrets and variables → Actions**, ajoutez :
   - Secrets `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` (clé privée de service Supabase).
   - Variable `SUPABASE_PROJECT_REF` (référence du projet).
   - Secret `SUPABASE_ACCESS_TOKEN` (jeton d’accès Supabase utilisé uniquement pour déployer la fonction).
5. Pour le bouton de collecte manuelle, créez un jeton GitHub à portée limitée pour **ce dépôt seulement**, avec **Actions: Read and write**. Dans Supabase **Edge Functions → Secrets**, ajoutez le secret `GITHUB_DISPATCH_TOKEN`. La fonction vérifie la session Supabase et l’appartenance à l’espace avant de demander à GitHub de lancer le workflow; le jeton n’est jamais envoyé au navigateur.
6. Dans GitHub **Actions**, lancez **Déployer la fonction de collecte** avec **Run workflow**. Le bouton de collecte du site sera utilisable après la réussite de ce déploiement.
7. (Facultatif, pour les e-mails) Vérifiez un expéditeur chez [Resend](https://resend.com/), puis ajoutez les secrets GitHub `RESEND_API_KEY` et `RESEND_FROM_EMAIL`. Dans le site, ouvrez **Sources et paramètres** et saisissez l’adresse qui doit recevoir les nouveaux éléments. Les e-mails listent titre, source, date et lien, sans résumé. L’envoi et les quotas dépendent du compte Resend.

## Publier sur GitHub Pages

Les fichiers du site sont à la racine du dépôt. Dans le dépôt GitHub, ouvrez **Settings → Pages → Build and deployment**, choisissez **Deploy from a branch**, sélectionnez la branche **main** et le dossier **/(root)**, puis cliquez sur **Save**. Si les changements ne sont pas encore sur `main`, faites-les d’abord intégrer à cette branche.

Après la publication, GitHub affiche l’adresse du site dans la page **Settings → Pages**. Ouvrez-la : la première page doit demander les deux valeurs publiques Supabase. Après connexion avec un compte membre, l’application affiche les pages de veille.

## Utilisation

- Ajoutez les concurrents, les sources RSS autorisées, les domaines utiles et l’adresse du récapitulatif dans l’interface. Aucun concurrent ni flux n’est prérempli.
- Les réseaux sociaux ne sont jamais collectés automatiquement. L’équipe peut saisir manuellement une information consultée via un accès autorisé; respectez les conditions de chaque plateforme.
- Le workflow `Collecte de veille RSS` se déclenche selon l’horaire GitHub Actions (cron à 06:00 UTC, un jour sur deux du mois) et possède aussi un déclenchement manuel dans **Actions**. Vérifiez que GitHub Actions est activé pour le dépôt; les horaires GitHub peuvent être retardés. Les erreurs des flux sont consignées et affichées dans **Sources et paramètres**.
- Le workflow `Tests du collecteur` exécute les tests automatiques à chaque publication de changements dans le collecteur ou ses tests.
- Le bouton **Lancer une collecte** demande à GitHub de démarrer le workflow. Il ne collecte rien si les secrets et la fonction Supabase n’ont pas été configurés.
- Les exports Excel sont de vrais classeurs `.xlsx` et chargent SheetJS depuis son CDN. L’export PDF utilise la commande d’impression du navigateur : choisissez **Enregistrer au format PDF**. Les filtres appliqués déterminent les éléments exportés.
- Les notes et décisions sont saisies par l’équipe. Le total de fiabilité reste **À noter** tant que les cinq critères ne sont pas complets. La concordance automatique repère uniquement les titres identiques.

## Confidentialité et limites

L’accès aux données nécessite un compte membre. Les règles Supabase RLS limitent chaque lecture et écriture à l’espace autorisé; la gestion des flux, paramètres et membres est réservée aux administrateurs. Les secrets de collecte sont conservés dans GitHub Actions ou Supabase, jamais dans les fichiers du site. Le navigateur stocke localement l’URL Supabase et sa clé publique. Le site charge le client Supabase et la bibliothèque d’export `.xlsx` depuis leurs CDN publics; les informations saisies ne sont pas envoyées à ces CDN. Ce dispositif technique ne suffit pas à lui seul à établir la conformité RGPD : le propriétaire reste responsable des règles d’accès, de conservation, de sauvegarde et des obligations d’information applicables.

Le collecteur ne visite que les flux HTTP(S) saisis dans l’application; il refuse les adresses réseau privées et les redirections vers celles-ci. Il n’extrait pas de réseaux sociaux, ne contourne aucune protection et limite chaque extrait RSS à 400 caractères. Vérifiez les droits d’auteur, licences, conditions d’utilisation et règles de conservation applicables avant d’ajouter une source. L’usage d’un flux officiel, y compris Légifrance, dépend de la disponibilité de ce flux et de ses conditions.

GitHub Pages ne fournit ni base de données, ni authentification de l’équipe, ni exécution de tâches de fond, ni service e-mail : ces fonctions dépendent des services configurés ci-dessus. Aucun service externe n’est configuré automatiquement par ce dépôt. Les validations locales portent sur le code et les tests du collecteur; aucune connexion réelle à Supabase, aucun e-mail et aucune publication Pages ne sont confirmés tant que le propriétaire n’a pas effectué ces réglages.
