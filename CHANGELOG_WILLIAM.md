# Changements du fork de William par rapport à llama.cpp

Point de départ : llama.cpp officiel, commit `e14727229`, le 16 décembre 2026.
Reconstitué le 28 décembre 2026 à partir de l'historique git. Les dates et les commits sont sûrs. Quand une description est une déduction, c'est écrit.

**Retrouver un changement** : `git show <commit>` montre exactement ce qui a été touché. Les commits jusqu'au 26 décembre sont ceux de GitHub, branche `attente`.

**États** : `actif` (utilisé tous les jours), `option` (présent, à allumer), `écarté` (essayé, pas gardé), `mesure` (outil de banc).

## Où on en est

| | Avant | Au 25 décembre |
|---|---|---|
| Gemma 4 31B Q5, conversation neuve | 15,7 mots/s | 55,3 mots/s |
| Gemma 4 31B Q5, à 60 000 jetons | 9,9 mots/s | 53,7 mots/s |

Ces chiffres viennent des bancs avant/après du 25 décembre. Ils comptent aussi les réglages (mode tensor, devineur MTP), pas seulement le code.

## Moteur

### Lecture et écriture de l'attention sur les cartes

| N° | Date | Changement | Réglage | État | Commit |
|---|---|---|---|---|---|
| M01 | 19/12 | Noyau « tile » pour les têtes de 512 de Gemma, cache en q4_0/q8_0 | `GGML_CUDA_FA_TILE_Q512` | option | `47263ba34` |
| M02 | 21/12 | Chemin MMA natif q4_0 pour les têtes de 512, préchargement L2 | `GGML_CUDA_FA_MMA_Q512` | actif | `2c1bde0a2` |
| M03 | 22/12 | Chargeur par blocs pour l'écriture mot à mot | avec M02 | actif | `a5affb8ef` |
| M04 | 23/12 | Lecture en avance de K et V pendant la lecture du prompt, et q5_0 | `GGML_CUDA_FA_KQ_F16` coupe | actif | `9200abf18` |
| M05 | 23/12 | Écriture en avance pour les lots de 4 | | actif | `e671a1071` |
| M06 | 23/12 | Cache q8_0 lu sur place dans les couches à fenêtre glissante | | actif | `274eec5b2` |
| M07 | 23/12 | Attention de fenêtre jusqu'à 8 colonnes, multiplication Q5_K sur peu de lignes | `GGML_CUDA_MMQ_FEW_ODD` | actif | `3488855ff` |
| M08 | 23/12 | 256 fils pour cette attention, aussi précis que le noyau F16 | | actif | `6d09e5163` |
| M09 | 23/12 | Noyau de taille 72 pour la vision de Gemma | | actif | `e7604a3ed` |

### Mémoire de la conversation (cache KV)

| N° | Date | Changement | Réglage | État | Commit |
|---|---|---|---|---|---|
| M10 | 22/12 | Type à part pour les couches à fenêtre glissante | `LLAMA_KV_SWA_TYPE=q8_0` | actif | `6510ef47a` |
| M11 | 22/12 | Recherche de place du devineur et masque plus rapides | `LLAMA_FAST_KV` | actif | `fb8b35aec` |
| M12 | 22/12 | Simulation de la fusion K=V, pour juger la qualité avant de coder | `LLAMA_KV_FUSE_SIM` | mesure | `ede1156bf` |
| M13 | 22/12 | K et V fusionnés dans les couches globales, noyaux q5_0 et q8_0 (recette A) | `LLAMA_KV_FUSE=1` | remplacé par M15 | `398b952b6` |
| M14 | 22/12 | Masque malin : seule la fin du masque est refaite | `LLAMA_MASK_TAIL` | actif | `a70709ca7` |
| M15 | 25/12 | Recette B : seul V est gardé, 512 valeurs par tête | `LLAMA_KV_FUSE=2` | actif | `5e5eb78d5` |
| M16 | 26/12 | Un graphe réutilisé retrouve ses tranches quand le devineur a écrit par-dessus | | actif, correction | `dab6b238a` |

### Deux cartes ensemble (mode tensor)

| N° | Date | Changement | Réglage | État | Commit |
|---|---|---|---|---|---|
| M17 | 22/12 | Têtes d'attention partagées au plus proche du réglage demandé | `LLAMA_TS_ATTN_NEAREST` | actif | `6b5666bac` |
| M18 | 22/12 | Couche de sortie partagée entre les cartes | `LLAMA_TS_SPLIT_TIED_OUTPUT` | actif | `2748c689a` |
| M19 | 23/12 | Recouvrement des échanges, première version : aucun gain sous Windows | | écarté | `e262004ed` |
| M20 | 23/12 | Recouvrement des échanges par paires, idée de Piggidragon | `LLAMA_SPLIT_OVERLAP` | actif | `23c3a1199` |
| M21 | 25/12 | Cartons 2 : échanges en 8 bits | | écarté, retiré | `a93a1dfd2` |

### Devineur, choix des mots, entrées

| N° | Date | Changement | Réglage | État | Commit |
|---|---|---|---|---|---|
| M22 | 22/12 | Choix rapide des meilleurs mots (top-k) | `LLAMA_FAST_TOPK` | actif | `ae7ceee9c` |
| M23 | 25/12 | Cartons 1 : entrées envoyées d'un coup, vérification à plusieurs | `LLAMA_FAST_INPUTS`, `LLAMA_FAST_VERIFY` | option | `7de2a00f8` |
| M24 | 25/12 | Cartons 3 : le devineur MTP en une seule fois | `LLAMA_MTP_UNROLL` | option | `dcb67d1ce` |
| M25 | 25/12 | Cartons 4 : blocs de la fusion rangés par sorte | toujours là depuis M26 | actif | `20fae71be` |
| M26 | 25/12 | Cartons 5 : le noyau ne lit plus que les blocs rangés | avec M15 | actif | `7cdeaf248` |
| M27 | 26/12 | Attente avant le premier mot : images gardées prêtes, sauvegardes en double sautées, dernière conversation préchauffée au démarrage | | actif | `2846e7d4b` |
| M28 | 26/12 | Devineur DFlash compatible avec le mode tensor, pour Muse | | actif avec Muse | titre « DFlash2 avec le partage tensor » |

### Bancs et compilation

| N° | Date | Changement | Réglage | État | Commit |
|---|---|---|---|---|---|
| M29 | 22/12 | Mesure de qualité sur des jetons déjà découpés | `LLAMA_PPL_TOKENS` | mesure | `359a9d009` |
| M30 | 23/12 | Compilation rapide : un noyau par fichier, seulement ceux de Gemma | `GGML_CUDA_FA_GEMMA_ONLY` | option de compilation | `b6dab377b` |
| M31 | 24/12 | Noter seulement la fin des longs contextes | `LLAMA_PPL_LAST` | mesure | avec M15 |

## Interface (Llama Chat)

### Du 16 au 21 décembre, faits à la main sur GitHub

Ces commits s'appellent presque tous « Update ... ». Leur contenu a été relu pour écrire ces lignes.

| N° | Date | Changement | Commits principaux |
|---|---|---|---|
| I01 | 16/12 | Bouton haut-parleur sous les réponses, voix du navigateur, sans lire les signes du markdown | `5b3044dff` `22f26568c` |
| I02 | 17/12 | Un message qui ne part pas rend le brouillon | `e2646756d` |
| I03 | 17/12 | Modifier un message coupe la réponse en cours au lieu de refuser | `d134c8d30` |
| I04 | 17/12 | Heure affichée sous les messages | `239b9a1f7` `16df826af` |
| I05 | 17/12 | Date et heure envoyées au modèle devant chaque message de William | `71827ed99` `2d01bf340` |
| I06 | 17/12 | Photo de l'assistante, en rond à côté des réponses, agrandie au clic, choisie dans les options | `7e55903c5` `0eac438bf` `8d9b533f7` |
| I07 | 18/12 | La voix lit la réponse seule, pas les outils | `0c8819e0d` |
| I08 | 18/12 | Voix Supertonic du PC, avec ses réglages | `f9c2229de` `8fb393ad9` |
| I09 | 18/12 | Le message système ne s'ouvre plus tout seul en édition | `7497cd8c7` `77f426354` |
| I10 | 20/12 | Pause et commandes de lecture du téléphone | `676b7807f` |
| I11 | 20/12 | Voix phrase par phrase, démarrage immédiat | `553453850` |
| I12 | 20/12 | Bouton « Renvoyer » sous ses propres messages | `bd276f8cc` `1fe175f98` |
| I13 | 20/12 | Modifier un message ne fait plus sauter la page | `e42511b36` `e4eead920` |
| I14 | 20/12 | Bouton de partage retiré, rangée d'icônes qui défile | `8b0a872e9` `50e4306b6` |
| I15 | 21/12 | Mode de permission déplacé dans le panneau des outils | `ac56d9a06` `f1730b54e` |
| I16 | 21/12 | Bloc de pensée : le défilement ne lutte plus contre la main | `10a3288b4` `7f06a3e6a` |
| I17 | 21/12 | Appui long sur téléphone : menu, puis choix d'un mot si on reste appuyé | `dc4aa6765` `2db1772f3` |

### Du 24 au 26 décembre

| N° | Date | Changement | Commit |
|---|---|---|---|
| I18 | 24/12 | Curseur en fin de message, jauge de contexte, contexte connu du modèle | `fa39bc05b` |
| I19 | 24/12 | Dictée dans le champ de saisie, sur PC, avec ponctuation et majuscules | `a721c239b` `a89844068` |
| I20 | 24/12 | Le modèle se réveille à la fin d'une tâche de fond, bip et onglet | `57115e889` |
| I21 | 24/12 | Atelier à côté du chat : état du PC, mission, liste, carnet | avec I26 |
| I22 | 24/12 | Conversations communes à tous les appareils | avec I26 |
| I23 | 24/12 | Coller en texte avec Ctrl+Maj+V, messages en attente jamais perdus | avec I26 |
| I24 | 25/12 | Une image dans la conversation ne bloque plus un modèle sans vision | avec I26 |
| I25 | 25/12 | Réponse dessinée 5 fois par seconde, la carte graphique reste au modèle | `69136c4f6` |
| I26 | 26/12 | Personnages et fiches SillyTavern, pièces jointes d'une conversation, clic dehors pour fermer une image | `69136c4f6` |
| I27 | 26/12 | Fichiers envoyés par Gemma, disque entier comme dossier de travail | `8ee930327` |
| I28 | 26/12 | Le curseur suit la dictée, supprimer une réponse enlève toutes ses versions | `1835527a7` |
| I29 | 26/12 | Le modèle choisi l'emporte sur celui de l'historique | `53519aee0` |
| I30 | 26/12 | Une réponse modifiée ne disparaît plus | `48cb93583` |

### Depuis le 26 décembre au soir, livrée avec le harnais

| N° | Harnais | Changement |
|---|---|---|
| I31 | 0.5.6 à 0.5.8 | Continuer après une réponse finie ; interrupteur Bulle / PC libre / Éteints ; reprise après écran éteint ou changement de réseau |
| I32 | 0.5.9 | Heure exacte des messages ; mission, liste et carnet remis à zéro |
| I33 | 0.5.10 à 0.5.11 | Déposer un fichier dans l'atelier, télécharger dans l'appli, croix visible au doigt |
| I34 | 0.5.12 | Silence avant la voix, pour la voiture |
| I35 | 0.5.13 | Dictée du téléphone par l'appli Android |
| I36 | 0.5.14 | Message très lourd signalé, clavier qui reste ouvert, réveils en retard corrigés |
| I37 | 0.5.15 | Voix haute dans l'appli Android |
| I38 | 0.5.16 | Glisser vers la gauche ouvre l'atelier ; le gardien dans les options |
| I39 | 0.5.17 | Haut-parleur sur la pensée, une seule voix à la fois |
| I40 | 0.6.0 | Agents dans l'atelier : cartes, conversation, combien |
| I41 | 0.6.1 | L'atelier défile, tiroirs, noms de fichiers entiers |
| I42 | 0.6.2 | Le gardien dans le menu, MCP dans les options, vitesse des agents, retour à l'endroit exact de lecture |
| I43 | 0.6.4 | Messages entre agents visibles, bouton du gardien sur téléphone |

## Hors de ce dépôt

Ces programmes ne sont pas dans le fork. Leur code est sur le PC.

| Quoi | Où | Rôle |
|---|---|---|
| La maison (harnais) | `G:\harnais` | Conversations, atelier, bulle, fiches, agents. Sert l'interface sur le port 8080 |
| Le gardien | `G:\gardien` | Allume, éteint, met à jour, port 8070. Fermeture douce depuis la 0.6.3 |
| La bulle | WSL2 | Linux isolé où Gemma travaille |
| L'appli Android | dans la bulle, sauvegarde dans `G:\gemma_atelier\sauvegarde_appli` | Écrite par Gemma |
| Recherche web | `G:\search_mcp` | Serveur MCP |
| Lanceurs | `G:\llama_src\*.bat` | gemma, menu, agents, images, qat, live |

## Pour la suite

1. Chaque livraison a un numéro, et sa ligne ici **avant** de partir.
2. Un changement du moteur prend le prochain M, un changement de l'interface le prochain I.
3. Une fonction retirée garde sa ligne, avec l'état « retiré » et la raison.

## À confirmer par William

- M23 et M24 : ils ne sont pas allumés dans la dernière copie de `gemma.bat` que j'ai lue. Le sont-ils maintenant ?
- M01 : remplacé par M02 dans l'usage. À retirer un jour ?
- Les changements qui n'ont jamais été enregistrés dans git, s'il y en a eu avant le 16 décembre.
