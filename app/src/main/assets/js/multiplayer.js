const BC_CHANNEL_NAME = 'tho_ren_ham_mo_mp_v1';

function encodeSignal(obj) {
  const json = JSON.stringify(obj);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return 'TR1:' + btoa(bin);
}

function decodeSignal(str) {
  const trimmed = String(str || '').trim();
  const payload = trimmed.startsWith('TR1:') ? trimmed.slice(4) : trimmed;
  const bin = atob(payload);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  const json = new TextDecoder().decode(bytes);
  return JSON.parse(json);
}

export class MultiplayerManager {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.localId = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    this.localName = 'Thợ Rèn';
    this.roomCode = '';
    this.role = 'offline'; // 'offline' | 'host' | 'guest'
    this.mode = 'none'; // 'none' | 'broadcast' | 'webrtc'
    this.connected = false;
    this.worldSeed = '123456';
    this.peers = new Map(); // id -> { id, name, x, y, z, yaw, inMine, tier, swingSeq, lastSeen }

    this.bc = null;
    this.pc = null;
    this.dc = null;
    this._heartbeatTimer = null;
    this._staleTimer = null;
  }

  _notify() {
    this.callbacks.onStatusChange?.(this.getStatusSummary());
    this.callbacks.onPeersChanged?.(this.getPeersList());
  }

  getStatusSummary() {
    return {
      role: this.role,
      mode: this.mode,
      connected: this.connected,
      roomCode: this.roomCode,
      peerCount: this.peers.size,
      localId: this.localId,
      localName: this.localName,
      worldSeed: this.worldSeed,
    };
  }

  getPeersList() {
    return Array.from(this.peers.values());
  }

  setLocalName(name) {
    this.localName = String(name || 'Thợ Rèn').trim().slice(0, 18) || 'Thợ Rèn';
  }

  _startTimers() {
    this._stopTimers();
    this._heartbeatTimer = setInterval(() => {
      if (this.mode === 'broadcast' && this.bc && this.connected) {
        this.bc.postMessage({
          type: 'ping',
          from: this.localId,
          room: this.roomCode,
          name: this.localName,
          role: this.role,
          seed: this.worldSeed,
        });
      }
    }, 2000);

    this._staleTimer = setInterval(() => {
      const now = Date.now();
      let removed = false;
      for (const [id, peer] of this.peers.entries()) {
        if (now - (peer.lastSeen || 0) > 8500) {
          this.peers.delete(id);
          this.callbacks.onPeerLeft?.(id);
          removed = true;
        }
      }
      if (removed) this._notify();
    }, 2500);
  }

  _stopTimers() {
    if (this._heartbeatTimer) {
      clearInterval(this._heartbeatTimer);
      this._heartbeatTimer = null;
    }
    if (this._staleTimer) {
      clearInterval(this._staleTimer);
      this._staleTimer = null;
    }
  }

  // ---- Same-device multi-tab discovery & instant sync via BroadcastChannel ----
  startLocalTabRoom(roomCode, seed, playerName, asHost = true) {
    this.disconnect();
    this.setLocalName(playerName);
    this.roomCode = String(roomCode || Math.floor(1000 + Math.random() * 9000)).trim().toUpperCase();
    this.worldSeed = String(seed || '123456');
    this.role = asHost ? 'host' : 'guest';
    this.mode = 'broadcast';

    if (typeof BroadcastChannel === 'undefined') {
      throw new Error('Trình duyệt này không hỗ trợ BroadcastChannel.');
    }
    this.bc = new BroadcastChannel(BC_CHANNEL_NAME);
    this.connected = true;
    this.bc.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg || msg.from === this.localId) return;
      if (msg.room !== this.roomCode) return;
      this._handleIncomingPacket(msg.from, msg);
    };
    this.bc.postMessage({
      type: 'join',
      from: this.localId,
      room: this.roomCode,
      name: this.localName,
      role: this.role,
      seed: this.worldSeed,
    });
    this._startTimers();
    this._notify();
    return this.roomCode;
  }

  // ---- Real WebRTC P2P (serverless manual Offer/Answer handshake) ----
  _createPeerConnection() {
    if (typeof RTCPeerConnection === 'undefined') {
      throw new Error('Thiết bị chưa hỗ trợ WebRTC P2P.');
    }
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'connected') {
        this.connected = true;
        this._notify();
      } else if (st === 'failed' || st === 'disconnected' || st === 'closed') {
        if (this.mode === 'webrtc') {
          this.connected = false;
          for (const id of Array.from(this.peers.keys())) {
            this.peers.delete(id);
            this.callbacks.onPeerLeft?.(id);
          }
          this._notify();
        }
      }
    };
    return pc;
  }

  _bindDataChannel(dc) {
    this.dc = dc;
    dc.onopen = () => {
      this.connected = true;
      this._sendRaw({
        type: 'join',
        from: this.localId,
        name: this.localName,
        role: this.role,
        seed: this.worldSeed,
      });
      this._startTimers();
      this._notify();
    };
    dc.onclose = () => {
      this.connected = false;
      this._notify();
    };
    dc.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (!msg || msg.from === this.localId) return;
        this._handleIncomingPacket(msg.from || 'rtc_peer', msg);
      } catch (_e) {
        // Ignore malformed packets
      }
    };
  }

  _waitIceComplete(pc, timeoutMs = 1800) {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      const onState = () => {
        if (pc.iceGatheringState === 'complete') {
          clearTimeout(timer);
          pc.removeEventListener('icegatheringstatechange', onState);
          resolve();
        }
      };
      pc.addEventListener('icegatheringstatechange', onState);
    });
  }

  async createHostOffer(seed, playerName) {
    this.disconnect();
    this.setLocalName(playerName);
    this.worldSeed = String(seed || '123456');
    this.role = 'host';
    this.mode = 'webrtc';
    this.roomCode = `P2P-${this.worldSeed.slice(0, 4)}`;

    const pc = this._createPeerConnection();
    this.pc = pc;
    const dc = pc.createDataChannel('game-sync');
    this._bindDataChannel(dc);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await this._waitIceComplete(pc, 1800);

    const code = encodeSignal({
      v: 1,
      type: 'offer',
      hostName: this.localName,
      seed: this.worldSeed,
      sdp: pc.localDescription.sdp,
    });
    this._notify();
    return code;
  }

  async joinWithHostOffer(offerCode, playerName) {
    const parsed = decodeSignal(offerCode);
    if (!parsed || parsed.type !== 'offer' || !parsed.sdp) {
      throw new Error('Mã mời không hợp lệ.');
    }
    this.disconnect();
    this.setLocalName(playerName);
    this.worldSeed = String(parsed.seed || this.worldSeed);
    this.role = 'guest';
    this.mode = 'webrtc';
    this.roomCode = `P2P-${this.worldSeed.slice(0, 4)}`;

    const pc = this._createPeerConnection();
    this.pc = pc;
    pc.ondatachannel = (ev) => {
      this._bindDataChannel(ev.channel);
    };

    await pc.setRemoteDescription({ type: 'offer', sdp: parsed.sdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await this._waitIceComplete(pc, 1800);

    this.callbacks.onSeedSync?.(this.worldSeed);
    this._notify();

    return {
      answerCode: encodeSignal({
        v: 1,
        type: 'answer',
        guestName: this.localName,
        sdp: pc.localDescription.sdp,
      }),
      hostName: parsed.hostName || 'Chủ Phòng',
      seed: this.worldSeed,
    };
  }

  async acceptGuestAnswer(answerCode) {
    if (!this.pc || this.role !== 'host') {
      throw new Error('Chưa tạo phòng WebRTC để nhận mã trả lời.');
    }
    const parsed = decodeSignal(answerCode);
    if (!parsed || parsed.type !== 'answer' || !parsed.sdp) {
      throw new Error('Mã trả lời không hợp lệ.');
    }
    await this.pc.setRemoteDescription({ type: 'answer', sdp: parsed.sdp });
    this._notify();
    return parsed.guestName || 'Khách';
  }

  _sendRaw(payload) {
    const packet = {
      ...payload,
      from: this.localId,
      room: this.roomCode,
    };
    if (this.mode === 'broadcast' && this.bc && this.connected) {
      this.bc.postMessage(packet);
    } else if (this.mode === 'webrtc' && this.dc && this.dc.readyState === 'open') {
      try {
        this.dc.send(JSON.stringify(packet));
      } catch (_e) {
        // Ignore send errors while closing
      }
    }
  }

  _handleIncomingPacket(peerId, msg) {
    const existing = this.peers.get(peerId) || {
      id: peerId,
      name: msg.name || 'Đồng Đội',
      x: 0,
      y: 0,
      z: 3.6,
      yaw: 0,
      inMine: false,
      tier: 1,
      swingSeq: 0,
      heldTool: 'pickaxe',
      lastSeen: Date.now(),
    };

    if (msg.type === 'join' || msg.type === 'ping') {
      existing.name = msg.name || existing.name;
      existing.lastSeen = Date.now();
      this.peers.set(peerId, existing);
      if (msg.role === 'host' && this.role === 'guest' && msg.seed && msg.seed !== this.worldSeed) {
        this.worldSeed = String(msg.seed);
        this.callbacks.onSeedSync?.(this.worldSeed);
      }
      if (msg.type === 'join') {
        this._sendRaw({
          type: 'ping',
          name: this.localName,
          role: this.role,
          seed: this.worldSeed,
        });
      }
      this._notify();
      return;
    }

    if (msg.type === 'leave') {
      if (this.peers.has(peerId)) {
        this.peers.delete(peerId);
        this.callbacks.onPeerLeft?.(peerId);
        this._notify();
      }
      return;
    }

    if (msg.type === 'state') {
      existing.name = msg.name || existing.name;
      existing.x = Number(msg.x) || 0;
      existing.y = Number(msg.y) || 0;
      existing.z = Number(msg.z) || 0;
      existing.yaw = Number(msg.yaw) || 0;
      existing.inMine = Boolean(msg.inMine);
      existing.tier = Number(msg.tier) || 1;
      existing.heldTool = msg.heldTool || 'pickaxe';
      existing.swingSeq = Number(msg.swingSeq) || 0;
      existing.moving = Boolean(msg.moving);
      existing.sprinting = Boolean(msg.sprinting);
      existing.medkitUsing = Boolean(msg.medkitUsing);
      existing.lastSeen = Date.now();
      this.peers.set(peerId, existing);
      this.callbacks.onPeerState?.(peerId, existing);
      return;
    }

    if (msg.type === 'rock_hit') {
      existing.lastSeen = Date.now();
      this.peers.set(peerId, existing);
      this.callbacks.onRockHit?.({
        peerId,
        tier: Number(msg.tier) || 1,
        rockIndex: Number(msg.rockIndex),
        damage: Number(msg.damage) || 0,
      });
      return;
    }

    if (msg.type === 'chat') {
      existing.lastSeen = Date.now();
      this.peers.set(peerId, existing);
      this.callbacks.onChat?.({
        fromName: msg.name || existing.name,
        text: String(msg.text || '').slice(0, 120),
      });
    }
  }

  broadcastPlayerState(stateObj) {
    if (!this.connected) return;
    this._sendRaw({
      type: 'state',
      name: this.localName,
      x: Number(stateObj.x.toFixed(3)),
      y: Number(stateObj.y.toFixed(3)),
      z: Number(stateObj.z.toFixed(3)),
      yaw: Number(stateObj.yaw.toFixed(3)),
      inMine: Boolean(stateObj.inMine),
      tier: Number(stateObj.tier) || 1,
      heldTool: stateObj.heldTool || 'pickaxe',
      swingSeq: stateObj.swingSeq || 0,
      moving: Boolean(stateObj.moving),
      sprinting: Boolean(stateObj.sprinting),
      medkitUsing: Boolean(stateObj.medkitUsing),
    });
  }

  broadcastRockHit(tier, rockIndex, damage) {
    if (!this.connected) return;
    this._sendRaw({
      type: 'rock_hit',
      tier,
      rockIndex,
      damage,
    });
  }

  sendChat(text) {
    if (!this.connected || !String(text || '').trim()) return false;
    this._sendRaw({
      type: 'chat',
      name: this.localName,
      text: String(text).trim().slice(0, 120),
    });
    return true;
  }

  disconnect() {
    if (this.connected) {
      try {
        this._sendRaw({ type: 'leave', name: this.localName });
      } catch (_e) {
        // Ignore errors during teardown
      }
    }
    this._stopTimers();
    if (this.bc) {
      this.bc.close();
      this.bc = null;
    }
    if (this.dc) {
      try {
        this.dc.close();
      } catch (_e) {}
      this.dc = null;
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch (_e) {}
      this.pc = null;
    }
    for (const id of Array.from(this.peers.keys())) {
      this.peers.delete(id);
      this.callbacks.onPeerLeft?.(id);
    }
    this.connected = false;
    this.role = 'offline';
    this.mode = 'none';
    this.roomCode = '';
    this._notify();
  }
}
