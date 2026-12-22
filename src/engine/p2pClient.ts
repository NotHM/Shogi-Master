import Peer, { DataConnection } from 'peerjs';
import type { BoardScaleId, LegalMove, PlayerSide } from './shogiEngine';

export type P2PTimeControlId = 'blitz' | 'rapid' | 'classical' | 'correspondence_2d';
export type P2PWarDraftPreset = 'balanced' | 'cavalry' | 'siege' | 'ascension';
export type P2PTransportKind = 'none' | 'peerjs' | 'manual_sdp';
export type P2PConnectionState = 'idle' | 'hosting' | 'connecting' | 'connected' | 'disconnected' | 'error';

export type P2PMessage =
  | {
      kind: 'match:start';
      scale: BoardScaleId;
      timeControl: P2PTimeControlId;
      hostName: string;
      warDraftPreset?: P2PWarDraftPreset;
      senteMs: number;
      goteMs: number;
    }
  | {
      kind: 'match:hello';
      guestName: string;
    }
  | {
      kind: 'move';
      fromR: number;
      fromC: number;
      moveObj: LegalMove;
      promoteDecision: boolean;
      autoSecondStep?: LegalMove | null;
      finishTurn?: boolean;
      seq?: number;
    }
  | {
      kind: 'drop';
      code: string;
      toR: number;
      toC: number;
      owner: PlayerSide;
      seq?: number;
    }
  | {
      kind: 'turn:finish';
      side: PlayerSide;
    }
  | {
      kind: 'turn:pass';
      fromTimerExpiry?: boolean;
    }
  | {
      kind: 'evolution';
      r: number;
      c: number;
      chosenCode: string | null;
      tier?: number;
    }
  | {
      kind: 'clock:sync';
      senteMs: number;
      goteMs: number;
      turn: PlayerSide;
    }
  | {
      kind: 'chat';
      sender: string;
      text: string;
    }
  | {
      kind: 'resign';
      side: PlayerSide;
    }
  | {
      kind: 'rematch:request';
      sender: string;
      scale: BoardScaleId;
      timeControl: P2PTimeControlId;
    }
  | {
      kind: 'rematch:accept';
      scale: BoardScaleId;
      timeControl: P2PTimeControlId;
      warDraftPreset?: P2PWarDraftPreset;
    }
  | {
      kind: 'rematch:decline';
    };

export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const ROOM_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function generateRoomCode(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let suffix = '';
  for (let i = 0; i < bytes.length; i++) {
    suffix += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  }
  return `taikyoku-${suffix}`;
}

export function normalizeRoomCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.includes('room=')) {
    try {
      const parsed = new URL(trimmed, window.location.origin);
      const fromParam = parsed.searchParams.get('room');
      if (fromParam) return fromParam.trim();
    } catch {
      const match = trimmed.match(/[?&]room=([^&#]+)/);
      if (match) return decodeURIComponent(match[1]).trim();
    }
  }
  return trimmed;
}

export function buildInviteUrl(roomId: string): string {
  if (typeof window === 'undefined') return `?room=${encodeURIComponent(roomId)}`;
  return `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomId)}`;
}

export function isStaticHosting(): boolean {
  if (typeof window === 'undefined') return true;
  const host = window.location.hostname.toLowerCase();
  return host.endsWith('.github.io') || host.endsWith('.pages.dev') || host.endsWith('.netlify.app');
}

export function encodeSdpDescription(desc: RTCSessionDescriptionInit): string {
  const json = JSON.stringify(desc);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function decodeSdpDescription(token: string): RTCSessionDescriptionInit {
  const cleaned = token.trim().replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const json = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(json) as RTCSessionDescriptionInit;
  if (!parsed || typeof parsed.type !== 'string' || typeof parsed.sdp !== 'string') {
    throw new Error('Invalid SDP token format.');
  }
  return parsed;
}

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 4500): Promise<void> {
  if (pc.iceGatheringState === 'complete') {
    return Promise.resolve();
  }
  return new Promise(resolve => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      pc.removeEventListener('icegatheringstatechange', onStateChange);
      pc.removeEventListener('icecandidate', onCandidate);
      clearTimeout(timer);
      resolve();
    };
    const onStateChange = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    const onCandidate = (ev: RTCPeerConnectionIceEvent) => {
      if (!ev.candidate) finish();
    };
    const timer = setTimeout(finish, timeoutMs);
    pc.addEventListener('icegatheringstatechange', onStateChange);
    pc.addEventListener('icecandidate', onCandidate);
  });
}

function isValidP2PMessage(raw: unknown): raw is P2PMessage {
  return Boolean(raw && typeof raw === 'object' && typeof (raw as { kind?: unknown }).kind === 'string');
}

function formatPeerError(err: { type?: string; message?: string }): string {
  switch (err.type) {
    case 'unavailable-id':
      return 'Room code is already in use — click Generate Room Code to try another.';
    case 'peer-unavailable':
      return 'Room not found or host is offline. Double-check the code or invite link.';
    case 'network':
      return 'Lost connection to the PeerJS signaling server. Check your network and try again.';
    case 'server-error':
      return 'PeerJS signaling server error. Try again or use Manual WebRTC SDP.';
    case 'browser-incompatible':
      return 'Your browser does not support WebRTC data channels.';
    case 'ssl-unavailable':
      return 'WebRTC requires HTTPS on this host.';
    default:
      return err.message ? `P2P error: ${err.message}` : 'Unexpected P2P connection error.';
  }
}

export interface P2PClientCallbacks {
  onStatus: (message: string) => void;
  onStateChange: (state: P2PConnectionState, side: PlayerSide, transport: P2PTransportKind) => void;
  onRoomCode: (code: string) => void;
  onMessage: (msg: P2PMessage) => void;
  onConnected: (side: PlayerSide, transport: P2PTransportKind) => void;
  onDisconnected: (reason: string) => void;
}

export class P2PClient {
  private callbacks: P2PClientCallbacks;
  private peer: Peer | null = null;
  private peerConn: DataConnection | null = null;
  private manualPc: RTCPeerConnection | null = null;
  private manualDc: RTCDataChannel | null = null;
  private transport: P2PTransportKind = 'none';
  private side: PlayerSide = 'sente';
  private state: P2PConnectionState = 'idle';
  private sessionId = 0;

  constructor(callbacks: P2PClientCallbacks) {
    this.callbacks = callbacks;
  }

  public updateCallbacks(callbacks: P2PClientCallbacks): void {
    this.callbacks = callbacks;
  }

  public getTransport(): P2PTransportKind {
    return this.transport;
  }

  public getSide(): PlayerSide {
    return this.side;
  }

  public getState(): P2PConnectionState {
    return this.state;
  }

  public isConnected(): boolean {
    if (this.transport === 'peerjs') {
      return Boolean(this.peerConn?.open);
    }
    if (this.transport === 'manual_sdp') {
      return Boolean(this.manualDc && this.manualDc.readyState === 'open');
    }
    return false;
  }

  public send(msg: P2PMessage): boolean {
    try {
      if (this.transport === 'peerjs' && this.peerConn?.open) {
        this.peerConn.send(msg);
        return true;
      }
      if (this.transport === 'manual_sdp' && this.manualDc?.readyState === 'open') {
        this.manualDc.send(JSON.stringify(msg));
        return true;
      }
    } catch {
      this.callbacks.onStatus('Failed to send P2P message — connection may have dropped.');
    }
    return false;
  }

  public disconnect(silent = false): void {
    this.sessionId += 1;

    if (this.peerConn) {
      try {
        this.peerConn.close();
      } catch {
        // ignore
      }
      this.peerConn = null;
    }

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }

    if (this.manualDc) {
      try {
        this.manualDc.close();
      } catch {
        // ignore
      }
      this.manualDc = null;
    }

    if (this.manualPc) {
      try {
        this.manualPc.close();
      } catch {
        // ignore
      }
      this.manualPc = null;
    }

    this.transport = 'none';
    this.setState('idle', this.side, 'none');
    if (!silent) {
      this.callbacks.onRoomCode('');
      this.callbacks.onStatus('Disconnected. Ready to host or join.');
    }
  }

  public hostPeerRoom(customCode?: string): void {
    this.disconnect(true);
    const sid = this.sessionId;
    const code = normalizeRoomCode(customCode || '') || generateRoomCode();
    this.transport = 'peerjs';
    this.side = 'sente';
    this.callbacks.onRoomCode('');
    this.setState('hosting', 'sente', 'peerjs');
    this.callbacks.onStatus(`Creating room ${code}...`);

    const peer = new Peer(code, {
      config: { iceServers: DEFAULT_ICE_SERVERS },
    });
    this.peer = peer;

    peer.on('open', (id: string) => {
      if (sid !== this.sessionId) return;
      this.callbacks.onRoomCode(id);
      this.callbacks.onStatus(`Hosting [${id}] as ▲ Sente. Share the code or invite link.`);
    });

    peer.on('connection', (conn: DataConnection) => {
      if (sid !== this.sessionId) {
        conn.close();
        return;
      }
      // Reject extra connections while a match is already active
      if (this.peerConn && this.peerConn.open) {
        conn.close();
        return;
      }
      this.attachPeerConnection(conn, sid, 'sente');
    });

    peer.on('disconnected', () => {
      if (sid !== this.sessionId) return;
      if (!this.isConnected()) {
        this.callbacks.onStatus('Signaling server disconnected — reconnecting...');
        try {
          peer.reconnect();
        } catch {
          // ignore
        }
      }
    });

    peer.on('error', err => {
      if (sid !== this.sessionId) return;
      const msg = formatPeerError(err);
      this.setState('error', 'sente', 'peerjs');
      this.callbacks.onStatus(msg);
    });
  }

  public joinPeerRoom(rawRoomCode: string): void {
    const targetCode = normalizeRoomCode(rawRoomCode);
    if (!targetCode) {
      this.callbacks.onStatus('Enter a room code or paste an invite link first.');
      return;
    }

    this.disconnect(true);
    const sid = this.sessionId;
    this.transport = 'peerjs';
    this.side = 'gote';
    this.callbacks.onRoomCode(targetCode);
    this.setState('connecting', 'gote', 'peerjs');
    this.callbacks.onStatus(`Connecting to room ${targetCode}...`);

    const peer = new Peer({
      config: { iceServers: DEFAULT_ICE_SERVERS },
    });
    this.peer = peer;

    peer.on('open', () => {
      if (sid !== this.sessionId) return;
      const conn = peer.connect(targetCode, { reliable: true });
      this.attachPeerConnection(conn, sid, 'gote');
    });

    peer.on('error', err => {
      if (sid !== this.sessionId) return;
      const msg = formatPeerError(err);
      this.setState('error', 'gote', 'peerjs');
      this.callbacks.onStatus(msg);
    });
  }

  public async createManualOffer(): Promise<string> {
    this.disconnect(true);
    const sid = this.sessionId;
    this.transport = 'manual_sdp';
    this.side = 'sente';
    this.callbacks.onRoomCode('');
    this.setState('hosting', 'sente', 'manual_sdp');
    this.callbacks.onStatus('Gathering ICE candidates for Manual Offer...');

    const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
    this.manualPc = pc;
    const dc = pc.createDataChannel('taikyoku', { ordered: true });
    this.attachManualDataChannel(dc, sid, 'sente');
    this.attachManualPcListeners(pc, sid, 'sente');

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGathering(pc);

    if (sid !== this.sessionId || !pc.localDescription) {
      throw new Error('Manual offer cancelled.');
    }
    const token = encodeSdpDescription(pc.localDescription);
    this.callbacks.onStatus('Offer token ready — copy and send it to your opponent.');
    return token;
  }

  public async acceptManualOfferAndCreateAnswer(offerToken: string): Promise<string> {
    if (!offerToken.trim()) {
      throw new Error('Paste the Host Offer token first.');
    }

    const offerDesc = decodeSdpDescription(offerToken);
    this.disconnect(true);
    const sid = this.sessionId;
    this.transport = 'manual_sdp';
    this.side = 'gote';
    this.callbacks.onRoomCode('');
    this.setState('connecting', 'gote', 'manual_sdp');
    this.callbacks.onStatus('Generating Answer token...');

    const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
    this.manualPc = pc;
    this.attachManualPcListeners(pc, sid, 'gote');

    pc.ondatachannel = ev => {
      if (sid !== this.sessionId) return;
      this.attachManualDataChannel(ev.channel, sid, 'gote');
    };

    await pc.setRemoteDescription(offerDesc);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitForIceGathering(pc);

    if (sid !== this.sessionId || !pc.localDescription) {
      throw new Error('Manual answer cancelled.');
    }
    const token = encodeSdpDescription(pc.localDescription);
    this.callbacks.onStatus('Answer token ready — copy and send it back to the Host.');
    return token;
  }

  public async completeManualHandshake(answerToken: string): Promise<void> {
    if (!answerToken.trim()) {
      throw new Error('Paste the Guest Answer token first.');
    }
    if (!this.manualPc || this.transport !== 'manual_sdp') {
      throw new Error('Generate a Host Offer first before linking the Answer token.');
    }
    const ansDesc = decodeSdpDescription(answerToken);
    this.callbacks.onStatus('Completing WebRTC handshake...');
    await this.manualPc.setRemoteDescription(ansDesc);
  }

  private setState(state: P2PConnectionState, side: PlayerSide, transport: P2PTransportKind): void {
    this.state = state;
    this.callbacks.onStateChange(state, side, transport);
  }

  private attachPeerConnection(conn: DataConnection, sid: number, side: PlayerSide): void {
    this.peerConn = conn;

    conn.on('open', () => {
      if (sid !== this.sessionId) return;
      this.setState('connected', side, 'peerjs');
      const roleLabel = side === 'sente' ? '▲ Sente (Host)' : '△ Gote (Guest)';
      this.callbacks.onStatus(`Connected P2P! You play ${roleLabel}.`);
      this.callbacks.onConnected(side, 'peerjs');
    });

    conn.on('data', (raw: unknown) => {
      if (sid !== this.sessionId) return;
      if (isValidP2PMessage(raw)) {
        this.callbacks.onMessage(raw);
      }
    });

    conn.on('close', () => {
      if (sid !== this.sessionId) return;
      this.peerConn = null;
      this.setState('disconnected', side, 'peerjs');
      const reason = 'Opponent disconnected from the P2P room.';
      this.callbacks.onStatus(reason);
      this.callbacks.onDisconnected(reason);
    });

    conn.on('error', err => {
      if (sid !== this.sessionId) return;
      this.setState('error', side, 'peerjs');
      this.callbacks.onStatus(formatPeerError(err));
    });
  }

  private attachManualDataChannel(dc: RTCDataChannel, sid: number, side: PlayerSide): void {
    this.manualDc = dc;

    dc.onopen = () => {
      if (sid !== this.sessionId) return;
      this.setState('connected', side, 'manual_sdp');
      const roleLabel = side === 'sente' ? '▲ Sente (Host)' : '△ Gote (Guest)';
      this.callbacks.onStatus(`Manual WebRTC connected! You play ${roleLabel}.`);
      this.callbacks.onConnected(side, 'manual_sdp');
    };

    dc.onmessage = ev => {
      if (sid !== this.sessionId) return;
      try {
        const parsed = JSON.parse(String(ev.data)) as unknown;
        if (isValidP2PMessage(parsed)) {
          this.callbacks.onMessage(parsed);
        }
      } catch {
        // ignore malformed frames
      }
    };

    dc.onclose = () => {
      if (sid !== this.sessionId) return;
      this.manualDc = null;
      this.setState('disconnected', side, 'manual_sdp');
      const reason = 'Manual WebRTC channel closed.';
      this.callbacks.onStatus(reason);
      this.callbacks.onDisconnected(reason);
    };

    dc.onerror = () => {
      if (sid !== this.sessionId) return;
      this.setState('error', side, 'manual_sdp');
      this.callbacks.onStatus('Manual WebRTC data channel error.');
    };
  }

  private attachManualPcListeners(pc: RTCPeerConnection, sid: number, side: PlayerSide): void {
    pc.onconnectionstatechange = () => {
      if (sid !== this.sessionId) return;
      if (pc.connectionState === 'failed') {
        this.setState('error', side, 'manual_sdp');
        this.callbacks.onStatus('WebRTC connection failed (NAT/firewall may require a TURN relay).');
      } else if (pc.connectionState === 'disconnected') {
        this.callbacks.onStatus('WebRTC connection interrupted...');
      }
    };
  }
}
