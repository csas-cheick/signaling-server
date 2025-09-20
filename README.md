# Serveur de Signalisation WebSocket pour FadakCare

Ce serveur gère la signalisation WebRTC pour les sessions de télémedecine de FadakCare.

## Installation

```bash
npm install
```

## Démarrage

### Mode développement
```bash
npm run dev
```

### Mode production
```bash
npm start
```

## Configuration

Le serveur écoute par défaut sur le port 8080. Vous pouvez modifier cela en définissant la variable d'environnement `PORT`.

```bash
PORT=3001 npm start
```

## API WebSocket

### Connexion

Pour se connecter au serveur, utilisez l'URL suivante :
```
ws://localhost:8080?sessionId=SESSION_ID&userId=USER_ID&userName=USER_NAME
```

### Messages supportés

#### Signalisation WebRTC
- `offer` : Offre SDP pour établir une connexion
- `answer` : Réponse SDP à une offre
- `ice-candidate` : Candidat ICE pour la connectivité

#### Chat
- `chat-message` : Message de chat en temps réel

#### Statut des participants
- `mute-status` : Statut du micro (muté/non muté)
- `video-status` : Statut de la vidéo (activée/désactivée)

### Messages reçus

#### Gestion des participants
- `user-joined` : Un utilisateur a rejoint la session
- `user-left` : Un utilisateur a quitté la session
- `existing-participants` : Liste des participants déjà présents

#### Signalisation
- `offer`, `answer`, `ice-candidate` : Messages de signalisation WebRTC

#### Chat
- `chat-message` : Nouveau message de chat

## Architecture

Le serveur maintient :
- Une map des sessions actives (`sessionId` -> `Set<WebSocket>`)
- Une map des clients connectés (`WebSocket` -> `clientInfo`)

Chaque session peut avoir plusieurs participants, et le premier participant devient automatiquement l'hôte.

## Monitoring

Le serveur affiche des statistiques toutes les minutes :
- Nombre de sessions actives
- Nombre total de clients connectés
- Détails par session

## Sécurité

- Validation des paramètres de connexion requis
- Gestion gracieuse des déconnexions
- Isolation des sessions (les messages ne sont envoyés qu'aux participants de la même session)
