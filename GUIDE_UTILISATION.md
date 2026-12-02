# Guide d'Utilisation — SION / GestionPro PWA

Lien de la plateforme : https://davkakabalu905-collab.github.io/SION/

---

## 1. Fonctions communes à tous les profils

- **Connexion** : Connectez-vous avec votre **Nom d'utilisateur** et votre **Mot de passe** (aucun e-mail requis).
- **Mode Clair / Sombre** : Cliquez sur le bouton **Sombre / Clair** (icône lune/soleil) dans la barre du haut, sur l'écran de connexion ou dans **Paramètres**.
- **Confirmation avant suppression** : Toute suppression (projet, tâche, membre, groupe, opération financière, utilisateur, contribution) affiche une fenêtre de confirmation pour éviter toute erreur.
- **Installation PWA (Téléphone & PC)** : Cliquez sur **Installer** dans la barre du haut ou dans le menu latéral. Pour mettre à jour une PWA déjà installée, ouvrez l'app avec Internet puis fermez-la et rouvrez-la.

---

## 2. Profil Administrateur (Utilisateur Principal)

L'Administrateur contrôle toute la plateforme : **Tableau de Bord**, **Projets**, **Membres**, **Finances**, **Utilisateurs** et **Paramètres**.

### Connexion par défaut (à personnaliser ensuite)
- **Nom** : `Administrateur Principal` (ou `admin`)
- **Mot de passe** : `Admin2025!`

### Comment utiliser vos fonctionnalités
1. **Créer des comptes utilisateurs (`Utilisateurs`)** :
   - Cliquez sur **Créer un Utilisateur**.
   - Renseignez le **Nom de Connexion**, le **Mot de Passe** et choisissez le **Rôle** : `Administrateur`, `Chargé des Finances`, `Berger` ou `Membre d'église`.
2. **Nommer un Berger et lui confier des fidèles** :
   - Lors de la création ou modification d'un utilisateur **Berger**, cochez les fidèles dans **« Confier des fidèles / membres à ce Berger »**.
   - Si aucun groupe n'est sélectionné, l'application crée automatiquement une cellule dédiée (`Cellule — <Nom du Berger>`).
   - Vous pouvez aussi gérer les groupes dans **Membres → Groupes & Bergers**.
3. **Créer et piloter les projets (`Projets`)** :
   - Cliquez sur **Nouveau Projet** pour définir le titre, la description, le budget, les dates, le responsable, l'équipe et les tâches.
4. **Configurer l'organisation (`Paramètres`)** :
   - Changez le nom de l'organisation, la devise principale (`FC`, `USD`, `EUR`, `FCFA`) ou exportez vos données en JSON.

---

## 3. Profil Berger

Le **Berger** assure le suivi pastoral des fidèles qui lui sont confiés par l'Administrateur.

### Ce que vous voyez dès la connexion
- **Tableau de Bord** : La carte **« Mon Espace Berger — Mes Fidèles Confiés »** affiche tous vos fidèles avec leur numéro de téléphone et un bouton direct **Écrire (WhatsApp)**.
- **Membres** : Le filtre se place automatiquement sur **★ Mes Groupes (Berger)** pour afficher vos fidèles en priorité.

### Comment utiliser vos fonctionnalités
1. **Gérer vos fidèles confiés** :
   - Dans **Membres**, ajoutez un nouveau fidèle dans votre groupe (**Ajouter un Membre**) ou mettez à jour ses coordonnées (téléphone, statut, département).
   - Vous pouvez aussi créer ou modifier votre groupe dans **Membres → Groupes & Bergers**.
2. **Envoyer un message directement sur WhatsApp** :
   - Cliquez sur le bouton vert **WhatsApp / Écrire** sur la ligne d'un fidèle ou depuis votre **Espace Berger**.
   - Vérifiez le numéro (si le numéro commence par `0`, `+243` est ajouté automatiquement).
   - Utilisez un modèle rapide (*Salutation & Prière*, *Rappel Réunion*, *Prendre des nouvelles*) ou tapez votre message.
   - Cliquez sur **Envoyer sur WhatsApp** : WhatsApp s'ouvre directement avec le message prêt à être envoyé au fidèle.
3. **Participer aux projets** :
   - Consultez les projets dans **Projets** et enregistrez des contributions en **USD ($)** ou **FC** via **Contribuer ($ / FC)**.

---

## 4. Profil Chargé des Finances

Le **Chargé des Finances** gère la trésorerie et le suivi budgétaire (`Tableau de Bord`, `Finances`, `Projets`, `Paramètres`).

### Comment utiliser vos fonctionnalités
1. **Enregistrer une opération financière (`Finances`)** :
   - Cliquez sur **Nouvelle Opération**, choisissez **Entrée** ou **Sortie**, entrez le montant, la catégorie, la date et le projet associé.
2. **Suivre les budgets par projet** :
   - Consultez la section **Consommation Budgétaire par Projet** et filtrez le journal par type (`Entrées`, `Sorties`, `Projets`) ou par projet précis.
3. **Gérer les contributions en USD ($) et FC (`Projets`)** :
   - Sur chaque carte projet, cliquez sur **Contribuer ($ / FC)**.
   - Sélectionnez un membre ou saisissez le nom du donateur, entrez le montant, choisissez **USD ($)** ou **Franc Congolais (FC)** et le mode (*Espèces*, *Mobile Money*, *Virement*).
   - Le total en **USD** et le total en **FC** apparaissent séparément sur la carte du projet.
4. **Exporter** :
   - Cliquez sur **Exporter CSV** dans **Finances** pour télécharger le journal comptable.

---

## 5. Profil Membre d'église

Le **Membre d'église** dispose d'un accès de consultation (`Tableau de Bord`, `Projets`, `Membres`, `Paramètres`).

- **Projets** : Suivez l'avancement des projets, consultez les contributions et enregistrez une contribution via **Contribuer ($ / FC)**.
- **Membres** : Consultez le répertoire, votre groupe et le nom de votre **Berger** responsable.
- **Paramètres** : Consultez votre profil connecté et changez de thème (Clair / Sombre).
