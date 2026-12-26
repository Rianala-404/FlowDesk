# FlowDesk

FlowDesk est une application web de gestion et d’automatisation des processus internes pour les PME. Je l’ai conçue comme un projet personnel pour remplacer les demandes qui se perdent entre Excel, e-mails et WhatsApp par des circuits de validation clairs, configurables et traçables.

Depuis l’interface, un administrateur compose un formulaire, dessine un circuit de validation (conditions, validations parallèles, fins approuvée ou refusée), le publie, puis toute l’équipe soumet et traite des demandes. Chaque demande garde la version du processus en vigueur au moment de sa soumission.

## Ce que fait la version actuelle

- **Équipe et rôles** : espace de travail isolé par entreprise, inscription avec confirmation d’e-mail, invitations, rôles libres (Direction, Comptabilité, RH…), responsable hiérarchique, comptes désactivables.
- **Formulaires** : huit types de champs (texte court, texte long, nombre, montant en Ariary, date, liste, case à cocher, pièce jointe), ordre d’affichage, champ obligatoire, valeurs par défaut, bornes de validation, aperçu.
- **Circuit visuel** : validation attribuée à un collaborateur, un rôle ou au responsable du demandeur ; conditions sur les réponses (ET) ; blocs `fork → validations → join` pour les validations parallèles ; fins approuvée et refusée. Le circuit est contrôlé en continu et la publication est bloquée tant qu’il reste des erreurs.
- **Versions** : un brouillon par processus, publication d’une version figée, création d’une nouvelle version sans toucher aux demandes en cours.
- **Demandes** : brouillon privé, soumission, référence lisible (`ACH-2026-000042`), pièces jointes contrôlées (format, 5 Mo, quota de 50 Mo par espace), commentaires, décisions motivées, historique complet.
- **Validations parallèles** : plusieurs validations simultanées, regroupement avant de poursuivre, annulation des branches sœurs dès qu’une validation refuse.
- **Notifications** : dans l’application (cloche, page dédiée, lecture) et par e-mail (tâche à valider, demande approuvée ou refusée) via Brevo.
- **Tableaux de bord** : adaptés au rôle — statistiques d’activité pour l’administrateur, demandes en cours pour l’employé, file de validations pour l’approbateur.

Une démonstration publique, sans inscription, fait tourner une entreprise fictive (Miaraka Distribution) avec quatre personas (admin, employé, deux approbateurs), quatre processus d’exemple (achat, congé, note de frais, intervention technique) et une vingtaine de demandes déjà réparties dans tous les statuts. Un guide en quatre étapes est affiché sur le tableau de bord de la démo.

## Stack et choix

- **Front** : React 19, TypeScript strict, Vite, Tailwind CSS 4, TanStack Query, React Router. L’éditeur de circuit s’appuie sur React Flow, avec un positionnement automatique calculé par dagre et une vue « étape sélectionnée » éditable au clavier.
- **API** : Hono sur Cloudflare Workers (et un serveur Node pour le développement local). J’ai préféré une API unique à du code métier disséminé dans des fonctions SQL : les mêmes services servent le local et la production.
- **Base** : PostgreSQL. En local, `pnpm dev` démarre un PostgreSQL embarqué : Docker n’est pas nécessaire. En production, les migrations SQL de `supabase/migrations/` s’appliquent sur n’importe quel PostgreSQL (j’utilise l’offre gratuite Supabase).
- **Moteur de circuit** : module TypeScript pur dans `shared/workflow/`. Il ne dépend ni du DOM ni du serveur et sert à la fois à la simulation dans l’éditeur et à l’exécution réelle des demandes. Les transitions sont appliquées dans une transaction avec verrou de ligne.
- **Authentification** : sessions opaques hachées en base, mots de passe dérivés en PBKDF2-SHA256 (210 000 itérations) via WebCrypto, jetons d’invitation et de réinitialisation à usage unique.
- **E-mails** : boîte d’envoi (`email_outbox`) écrite dans la même transaction que l’action, puis traitée avec réessais. En développement, les e-mails sont capturés et consultables sur `/dev/mail` ; en production, ils partent par l’API Brevo.
- **Isolation** : chaque requête est portée par une adhésion à une organisation ; les tables sont en RLS sans politique ouverte, l’accès passe par l’API qui vérifie l’appartenance à l’espace.
- **Qualité** : Vitest pour le moteur et l’API (base PostgreSQL réelle), Playwright pour les parcours de bout en bout, axe-core pour l’accessibilité, GitHub Actions pour la CI.

## Lancer en local

Prérequis : Node.js 24 ou plus récent, pnpm 12. Aucun Docker, aucun compte externe.

```bash
pnpm install
pnpm dev
```

`pnpm dev` démarre le PostgreSQL embarqué (port 55432), applique les migrations, lance l’API sur le port 8787 et Vite sur http://localhost:5173.

- Site : http://localhost:5173
- Démonstration : http://localhost:5173/demo
- Boîte e-mail de test : http://localhost:5173/dev/mail
- API : http://localhost:8787/api/health

Commandes utiles :

```bash
pnpm db:reset        # vide le schéma et réapplique les migrations
pnpm db:seed         # réinitialise l’entreprise de démonstration
pnpm db:migrate      # applique les migrations en attente
```

Les valeurs par défaut de développement sont décrites dans `.env.example`. Copiez-le vers `.env.local` pour utiliser une autre base ou activer Brevo.

## Tests et vérifications

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test           # 37 tests Vitest : moteur, validation, auth, isolation, demandes, parallélisme, versions
pnpm test:e2e       # Playwright : 9 scénarios (démo, refus, brouillon, constructeur, comptes, axe, mobile)
pnpm build
```

Les tests Playwright démarrent leur propre pile isolée (PostgreSQL embarqué sur un autre port, API et Vite) et réinitialisent les données de démo entre les scénarios. Ils couvrent le parcours vitrine complet, un refus, un brouillon, la création et la publication d’un processus, l’inscription avec vérification d’e-mail, l’invitation, la réinitialisation de mot de passe, l’absence de débordement horizontal à 320 et 390 px, le menu mobile et axe-core sur les écrans principaux.

## Architecture

```text
shared/              types, schémas Zod, moteur de circuit, validation des réponses
server/              API Hono : routes, services, accès PostgreSQL, e-mails
  worker.ts          point d’entrée Cloudflare Workers + tâches planifiées
  dev.ts             point d’entrée Node pour le développement
src/                 application React
  components/        interface, éditeur de formulaire et de circuit
  pages/             accueil, authentification, espace de travail, démo
supabase/migrations/ schéma SQL
scripts/             PostgreSQL embarqué, migrations, serveur de test E2E
e2e/                 scénarios Playwright
```

## Déploiement

1. **Base** : créer un projet PostgreSQL (Supabase) et appliquer `supabase/migrations/20261226000001_init.sql`.
2. **API** : `pnpm deploy:api` déploie le Worker Cloudflare. Secrets à configurer avec `wrangler secret put` : `DATABASE_URL`, `BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`, `DEMO_RESET_TOKEN`. `APP_URL` (URL publique du front) et l’expéditeur se règlent dans `wrangler.toml`. Le Worker traite l’outbox toutes les 15 minutes et réinitialise la démo chaque nuit ; les routes `/api/internal/*` restent protégées par `DEMO_RESET_TOKEN`.
3. **Front** : `VITE_API_URL=https://<worker>/api pnpm build`, puis `pnpm exec wrangler pages deploy dist --project-name flowdesk`. Les en-têtes de sécurité et le repli SPA sont dans `public/_headers` et `public/_redirects`.

## Limites assumées de cette version

- Un compte appartient à un seul espace de travail ; les invitations refusent une adresse déjà rattachée à un autre espace.
- Pas de validation parallèle imbriquée : un bloc parallèle contient des validations, les conditions se placent avant ou après le bloc.
- Les pièces jointes sont stockées dans PostgreSQL (5 Mo par fichier, 50 Mo par espace, formats PDF, images, Word, Excel, CSV et TXT).
- Les relances automatiques, délégations, signatures électroniques, intégrations externes et abonnements ne font pas partie de cette version.
- La démonstration utilise une entreprise et des personnes fictives ; aucun retour d’utilisateur réel n’est revendiqué.

## Licence

Code sous licence MIT, voir [LICENSE](./LICENSE). Les contenus de démonstration (entreprise fictive, textes, visuels) restent la propriété de leur auteur.
