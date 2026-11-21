# DataLens

[English documentation](README.md)

DataLens est une application bilingue d’analyse et de nettoyage de données tabulaires. Importez un CSV ou choisissez une feuille d’un classeur XLSX pour examiner la qualité des données, appliquer des corrections et exporter le tableau obtenu.

- Recherchez des valeurs dans un aperçu paginé et filtrez les doublons, les valeurs manquantes ou les incohérences de type probables. Consultez le taux de remplissage et les statistiques par colonne, ou modifiez une cellule directement.
- Prévisualisez l’impact d’une correction avant de supprimer des doublons, des lignes ou des colonnes vides, de retirer les espaces superflus ou de remplir des cellules. Vous pouvez annuler la dernière correction ou restaurer le tableau importé.
- Exportez le tableau de travail en CSV ou XLSX, ou téléchargez un rapport JSON avec les statistiques et le nombre de lignes, de colonnes ou de cellules touchées par type de correction. La page **Données d’exemple** propose trois jeux fictifs pour essayer le parcours complet.

## Démarrage local

Utilisez Node.js 22.12 ou ultérieur dans la série 22, ou Node.js 24 ou ultérieur, avec npm. Le backend utilise Python 3.12 à 3.14. Sous Windows, Python 3.13 convient pour commencer.

Depuis la racine du dépôt, démarrez le frontend.

```sh
cd frontend
npm ci
npm run dev
```

Dans un second terminal, démarrez l’API depuis la racine du dépôt. Ces commandes utilisent Bash.

```sh
cd backend
python -m venv .venv
source .venv/bin/activate
python -m pip install -e ".[test]"
python -m uvicorn app.main:app --reload --no-access-log
```

Sous Windows PowerShell, utilisez directement le Python de l’environnement virtuel.

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e '.[test]'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --no-access-log
```

Ouvrez l’URL affichée par Vite, généralement `http://localhost:5173`. Vite transmet les requêtes `/api` à FastAPI sur le port 8000. L’API expose `/api/health` et sa documentation interactive à l’adresse `http://127.0.0.1:8000/docs`. Utilisez un seul processus API, car les sessions sont stockées dans sa mémoire.

## Stack et architecture

- Le [frontend](frontend/) utilise React, TypeScript, Vite, Tailwind CSS et Lucide. Les écrans s’appuient sur un client API typé et des dictionnaires de traduction partagés en français et en anglais.
- Le [backend](backend/app/) utilise Python, FastAPI et Pydantic. `api.py` gère les requêtes et les sessions, `datasets.py` lit et écrit les CSV et XLSX avec le module CSV de Python et openpyxl, et `processing.py` calcule les statistiques et applique les corrections à des tableaux immuables. Les identifiants stables des lignes et des colonnes rattachent les éditions et les filtres aux bonnes données. Les contrôles de révision rejettent les corrections fondées sur un état périmé.

## Tests

| Dossier | Commande | Usage |
| --- | --- | --- |
| `frontend` | `npm test` | Lancer les tests Vitest et React Testing Library |
| `frontend` | `npm run build` | Vérifier TypeScript et produire le build frontend |
| `backend` | `python -m pytest` | Lancer les tests de l’API et du traitement des données après installation des dépendances de test |

Sous Windows, lancez `.\.venv\Scripts\python.exe -m pytest` depuis `backend` si l’environnement virtuel est inactif.

## Limites et conservation des données

- Chaque fichier est limité à **10 Mo (10 000 000 octets)**. Un tableau peut contenir jusqu’à 100 000 lignes hors en-tête, 256 colonnes, 500 000 cellules vides comprises, 32 767 caractères par cellule et 10 millions de caractères en-têtes compris. Ces limites se cumulent : à 100 000 lignes, le tableau peut avoir au plus cinq colonnes.
- Le CSV accepte UTF-8, UTF-16 avec marque d’ordre des octets (BOM) et Windows-1252. Les séparateurs pris en charge sont la virgule, le point-virgule, la tabulation et la barre verticale. Les lignes non vides doivent avoir autant de champs que l’en-tête. Les valeurs sont importées comme du texte pour préserver notamment les zéros initiaux.
- L’import XLSX traite une feuille à la fois. L’archive est limitée à 2 000 éléments internes et 40 Mo décompressés. Le texte des formules est traité comme une chaîne. L’export XLSX crée une feuille avec les valeurs de travail et l’ordre des colonnes. La mise en forme et les autres feuilles sont omises. Les éditions et remplacements sont enregistrés comme du texte. L’export CSV préfixe d’une apostrophe les chaînes qui ressemblent à des formules.
- Les anomalies de type sont déduites par heuristique. La recherche et les filtres d’anomalies parcourent le tableau en mémoire, et les corrections déclenchent un nouveau calcul des statistiques.
- L’API garde en mémoire le tableau importé, le tableau de travail et un état pour l’annulation. Le serveur accepte huit jeux de données actifs par processus. Une session expire après 30 minutes d’inactivité ou prend fin au redémarrage de l’API. Fermer ou recharger l’onglet efface la référence à la session dans le navigateur. Exportez le tableau de travail avant de quitter si vous souhaitez le conserver.

## Captures d’écran

Les captures illustrent le jeu fictif de factures avant et après la suppression des doublons.

![Accueil de DataLens et interface d’import](docs/screenshots/home.png)

[Analyse avant nettoyage](docs/screenshots/analysis-before.png) · [Prévisualisation de la correction](docs/screenshots/cleaning-preview.png) · [Analyse après nettoyage](docs/screenshots/analysis-after.png)

## Améliorations possibles

- Mesurer le coût des filtres répétés sur les tableaux larges avant d’optimiser les parcours ou de relever les limites d’import.
- Ajouter un historique de corrections borné avec plusieurs niveaux d’annulation.
- Ajouter des tests navigateur de bout en bout contre l’API réelle pour l’import, le nettoyage et l’export.
