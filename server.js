const WebSocket = require('ws');
const { v4: uuidv4 } = require('uuid');
const url = require('url');

class SignalingServer {
  constructor(port = 8080) {
    this.port = port;
    this.sessions = new Map(); // sessionId -> Set<WebSocket>
    this.clients = new Map(); // WebSocket -> { sessionId, userId, userName, isHost }
    
    this.wss = new WebSocket.Server({ 
      port: this.port,
      verifyClient: this.verifyClient.bind(this)
    });
    
    this.wss.on('connection', this.handleConnection.bind(this));
    console.log(`🚀 Serveur de signalisation démarré sur le port ${this.port}`);
  }

  verifyClient(info) {
    const query = url.parse(info.req.url, true).query;
    const { sessionId, userId, userName } = query;
    
    if (!sessionId || !userId || !userName) {
      console.log('❌ Connexion refusée: paramètres manquants');
      return false;
    }
    
    return true;
  }

  handleConnection(ws, req) {
    const query = url.parse(req.url, true).query;
    const { sessionId, userId, userName } = query;
    
    console.log(`✅ Tentative de connexion: ${userName} (${userId}) dans la session ${sessionId}`);
    
    // Vérifier si cet utilisateur est déjà connecté dans cette session
    const existingClient = this.findClientInSession(sessionId, userId);
    if (existingClient) {
      console.log(`⚠️ Utilisateur ${userName} (${userId}) déjà connecté dans la session ${sessionId}, fermeture de l'ancienne connexion`);
      existingClient.close();
    }
    
    // Stocker les informations du client
    const clientInfo = {
      sessionId,
      userId,
      userName,
      isHost: false // Sera déterminé par la logique métier
    };
    
    this.clients.set(ws, clientInfo);
    
    // Ajouter le client à la session
    if (!this.sessions.has(sessionId)) {
      this.sessions.set(sessionId, new Set());
      clientInfo.isHost = true; // Premier client = hôte
    }
    
    this.sessions.get(sessionId).add(ws);
    
    console.log(`👥 Session ${sessionId} - Participants: ${this.sessions.get(sessionId).size}`);
    
    // Notifier les autres participants
    console.log(`📢 Diffusion user-joined pour ${userName} aux autres participants`);
    this.broadcastToSession(sessionId, {
      type: 'user-joined',
      userId,
      userName,
      isHost: clientInfo.isHost
    }, ws);
    
    // Envoyer la liste des participants existants au nouveau client
    this.sendExistingParticipants(ws, sessionId);
    
    // Configurer les gestionnaires d'événements
    ws.on('message', (message) => this.handleMessage(ws, message));
    ws.on('close', () => this.handleDisconnection(ws));
    ws.on('error', (error) => this.handleError(ws, error));
  }

  handleMessage(ws, message) {
    try {
      const data = JSON.parse(message);
      const clientInfo = this.clients.get(ws);
      
      if (!clientInfo) {
        console.log('❌ Client non trouvé');
        return;
      }
      
      console.log(`📨 Message reçu de ${clientInfo.userName}: ${data.type}`);
      
      switch (data.type) {
        case 'offer':
          this.handleOffer(ws, data);
          break;
        case 'answer':
          this.handleAnswer(ws, data);
          break;
        case 'ice-candidate':
          this.handleIceCandidate(ws, data);
          break;
        case 'chat-message':
          this.handleChatMessage(ws, data);
          break;
        case 'mute-status':
          this.handleMuteStatus(ws, data);
          break;
        case 'video-status':
          this.handleVideoStatus(ws, data);
          break;
        default:
          console.log(`⚠️ Type de message inconnu: ${data.type}`);
      }
    } catch (error) {
      console.error('❌ Erreur lors du traitement du message:', error);
    }
  }

  handleOffer(senderWs, data) {
    const targetWs = this.findClientByUserId(data.targetId);
    if (targetWs) {
      const senderInfo = this.clients.get(senderWs);
      this.sendToClient(targetWs, {
        ...data,
        fromId: senderInfo.userId
      });
    }
  }

  handleAnswer(senderWs, data) {
    const targetWs = this.findClientByUserId(data.targetId);
    if (targetWs) {
      const senderInfo = this.clients.get(senderWs);
      this.sendToClient(targetWs, {
        ...data,
        fromId: senderInfo.userId
      });
    }
  }

  handleIceCandidate(senderWs, data) {
    const targetWs = this.findClientByUserId(data.targetId);
    if (targetWs) {
      const senderInfo = this.clients.get(senderWs);
      this.sendToClient(targetWs, {
        ...data,
        fromId: senderInfo.userId
      });
    }
  }

  handleChatMessage(senderWs, data) {
    const senderInfo = this.clients.get(senderWs);
    this.broadcastToSession(senderInfo.sessionId, {
      type: 'chat-message',
      message: data.message,
      fromId: senderInfo.userId,
      senderName: senderInfo.userName,
      timestamp: new Date().toISOString()
    }, senderWs);
  }

  handleMuteStatus(senderWs, data) {
    const senderInfo = this.clients.get(senderWs);
    this.broadcastToSession(senderInfo.sessionId, {
      type: 'user-mute-status',
      userId: senderInfo.userId,
      isMuted: data.isMuted
    }, senderWs);
  }

  handleVideoStatus(senderWs, data) {
    const senderInfo = this.clients.get(senderWs);
    this.broadcastToSession(senderInfo.sessionId, {
      type: 'user-video-status',
      userId: senderInfo.userId,
      isVideoOff: data.isVideoOff
    }, senderWs);
  }

  handleDisconnection(ws) {
    const clientInfo = this.clients.get(ws);
    if (!clientInfo) return;
    
    console.log(`❌ Déconnexion: ${clientInfo.userName} (${clientInfo.userId})`);
    
    // Retirer le client de la session
    const sessionClients = this.sessions.get(clientInfo.sessionId);
    if (sessionClients) {
      sessionClients.delete(ws);
      
      // Si la session est vide, la supprimer
      if (sessionClients.size === 0) {
        this.sessions.delete(clientInfo.sessionId);
        console.log(`🗑️ Session ${clientInfo.sessionId} supprimée (vide)`);
      } else {
        // Notifier les autres participants
        this.broadcastToSession(clientInfo.sessionId, {
          type: 'user-left',
          userId: clientInfo.userId,
          userName: clientInfo.userName
        });
      }
    }
    
    // Supprimer le client de la map
    this.clients.delete(ws);
  }

  handleError(ws, error) {
    console.error('❌ Erreur WebSocket:', error);
    const clientInfo = this.clients.get(ws);
    if (clientInfo) {
      console.error(`Client: ${clientInfo.userName} (${clientInfo.userId})`);
    }
  }

  sendExistingParticipants(newClientWs, sessionId) {
    const sessionClients = this.sessions.get(sessionId);
    if (!sessionClients) return;
    
    const participants = [];
    sessionClients.forEach(clientWs => {
      if (clientWs !== newClientWs) {
        const clientInfo = this.clients.get(clientWs);
        if (clientInfo) {
          participants.push({
            userId: clientInfo.userId,
            userName: clientInfo.userName,
            isHost: clientInfo.isHost
          });
        }
      }
    });
    
    console.log(`📋 Envoi de ${participants.length} participants existants au nouveau client`);
    if (participants.length > 0) {
      this.sendToClient(newClientWs, {
        type: 'existing-participants',
        participants
      });
    }
  }

  findClientByUserId(userId) {
    for (const [ws, clientInfo] of this.clients.entries()) {
      if (clientInfo.userId === userId) {
        return ws;
      }
    }
    return null;
  }

  findClientInSession(sessionId, userId) {
    const sessionClients = this.sessions.get(sessionId);
    if (!sessionClients) return null;
    
    for (const ws of sessionClients) {
      const clientInfo = this.clients.get(ws);
      if (clientInfo && clientInfo.userId === userId) {
        return ws;
      }
    }
    return null;
  }

  broadcastToSession(sessionId, message, excludeWs = null) {
    const sessionClients = this.sessions.get(sessionId);
    if (!sessionClients) return;
    
    sessionClients.forEach(clientWs => {
      if (clientWs !== excludeWs && clientWs.readyState === WebSocket.OPEN) {
        this.sendToClient(clientWs, message);
      }
    });
  }

  sendToClient(ws, message) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  // Statistiques
  getStats() {
    return {
      totalSessions: this.sessions.size,
      totalClients: this.clients.size,
      sessions: Array.from(this.sessions.entries()).map(([sessionId, clients]) => ({
        sessionId,
        participantCount: clients.size
      }))
    };
  }
}

// Démarrer le serveur
const server = new SignalingServer(process.env.PORT || 8080);

// Gestion gracieuse de l'arrêt
process.on('SIGINT', () => {
  console.log('\n🛑 Arrêt du serveur...');
  server.wss.close(() => {
    console.log('✅ Serveur arrêté proprement');
    process.exit(0);
  });
});

// Endpoint de statut (pour monitoring)
setInterval(() => {
  const stats = server.getStats();
  console.log(`📊 Stats: ${stats.totalSessions} sessions, ${stats.totalClients} clients connectés`);
}, 60000); // Toutes les minutes

module.exports = SignalingServer;
