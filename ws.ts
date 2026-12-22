import type { Server } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { db, newId } from './db.ts';
import { getUserByToken, type AuthUser } from './auth.ts';

interface ClientConn {
  ws: WebSocket;
  user: AuthUser;
  chatRooms: Set<string>;
  liveClassId: string | null;
  participantRowId: string | null;
  joinedAtMs: number;
}

const clients = new Set<ClientConn>();

function send(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastChatRoom(roomId: string, payload: Record<string, unknown>): void {
  for (const c of clients) {
    if (c.chatRooms.has(roomId)) {
      send(c.ws, payload);
    }
  }
}

function broadcastLiveClass(liveClassId: string, payload: Record<string, unknown>, excludeUserId?: string): void {
  for (const c of clients) {
    if (c.liveClassId === liveClassId && (!excludeUserId || c.user.id !== excludeUserId)) {
      send(c.ws, payload);
    }
  }
}

export function pushUserNotification(userId: string, notification: Record<string, unknown>): void {
  for (const c of clients) {
    if (c.user.id === userId) {
      send(c.ws, { type: 'notification:new', notification });
    }
  }
}

function getLiveRoster(liveClassId: string) {
  const rows = db.prepare(`
    SELECT p.id, p.user_id, p.joined_at, p.left_at, p.connection_status, p.attendance_duration,
           p.hand_raised, p.is_muted, u.full_name, u.role
    FROM live_class_participants p
    JOIN users u ON u.id = p.user_id
    WHERE p.live_class_id = ?
    ORDER BY p.joined_at ASC
  `).all(liveClassId);
  return rows;
}

function finalizeAttendance(conn: ClientConn): void {
  if (!conn.liveClassId || !conn.participantRowId) return;
  const elapsedSec = Math.max(0, Math.round((Date.now() - conn.joinedAtMs) / 1000));
  const row = db.prepare('SELECT attendance_duration FROM live_class_participants WHERE id = ?').get(conn.participantRowId) as { attendance_duration: number } | undefined;
  const nextTotal = (row?.attendance_duration || 0) + elapsedSec;
  db.prepare(`
    UPDATE live_class_participants
    SET left_at = datetime('now'), connection_status = 'disconnected', attendance_duration = ?
    WHERE id = ?
  `).run(nextTotal, conn.participantRowId);
  broadcastLiveClass(conn.liveClassId, {
    type: 'class:roster',
    liveClassId: conn.liveClassId,
    participants: getLiveRoster(conn.liveClassId),
  });
  conn.liveClassId = null;
  conn.participantRowId = null;
}

export function canAccessChatRoom(user: AuthUser, roomId: string): boolean {
  const room = db.prepare('SELECT school_id, room_type FROM chat_rooms WHERE id = ?').get(roomId) as
    | { school_id: string; room_type: string }
    | undefined;
  if (!room) return false;
  if (user.role === 'global_admin') return true;
  if (room.school_id !== user.school_id) return false;
  if (user.role === 'school_admin') return true;
  const member = db.prepare('SELECT id FROM chat_room_members WHERE room_id = ? AND user_id = ?').get(roomId, user.id);
  if (member) return true;
  // Auto-allow course enrolled or live class teachers within same school for course/live rooms
  if (room.room_type === 'course_discussion' || room.room_type === 'live_class' || room.room_type === 'class_group') {
    if (user.role === 'teacher' || user.role === 'student') return true;
  }
  return false;
}

export function attachWebSocketServer(server: Server): void {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let conn: ClientConn | null = null;

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'auth') {
        const token = typeof msg.token === 'string' ? msg.token : undefined;
        const found = getUserByToken(token);
        if (!found || !found.twoFactorVerified) {
          send(ws, { type: 'auth:error', error: 'Invalid or expired session token.' });
          return;
        }
        conn = {
          ws,
          user: found.user,
          chatRooms: new Set(),
          liveClassId: null,
          participantRowId: null,
          joinedAtMs: 0,
        };
        clients.add(conn);
        send(ws, { type: 'auth:ok', userId: found.user.id, role: found.user.role });
        return;
      }

      if (!conn) {
        send(ws, { type: 'error', error: 'Authenticate first.' });
        return;
      }

      // Chat rooms
      if (type === 'chat:join') {
        const roomId = String(msg.roomId || '');
        if (!canAccessChatRoom(conn.user, roomId)) {
          send(ws, { type: 'error', error: 'You do not have access to this chat room.' });
          return;
        }
        conn.chatRooms.add(roomId);
        send(ws, { type: 'chat:joined', roomId });
        return;
      }

      if (type === 'chat:send') {
        const roomId = String(msg.roomId || '');
        const text = String(msg.message || '').trim();
        if (!text || !canAccessChatRoom(conn.user, roomId)) return;
        const id = newId('msg');
        const replyTo = msg.replyToId ? String(msg.replyToId) : null;
        const isAnn = conn.user.role === 'teacher' || conn.user.role === 'school_admin' ? (msg.isAnnouncement ? 1 : 0) : 0;
        db.prepare(`
          INSERT INTO chat_messages (id, room_id, sender_id, reply_to_id, message, is_announcement)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(id, roomId, conn.user.id, replyTo, text, isAnn);
        const created = db.prepare(`
          SELECT m.*, u.full_name as sender_name, u.role as sender_role
          FROM chat_messages m JOIN users u ON u.id = m.sender_id
          WHERE m.id = ?
        `).get(id) as Record<string, unknown>;
        broadcastChatRoom(roomId, { type: 'chat:message', roomId, message: created });
        return;
      }

      if (type === 'chat:edit') {
        const messageId = String(msg.messageId || '');
        const text = String(msg.message || '').trim();
        if (!text) return;
        const existing = db.prepare('SELECT room_id, sender_id FROM chat_messages WHERE id = ?').get(messageId) as { room_id: string; sender_id: string } | undefined;
        if (!existing || existing.sender_id !== conn.user.id) return;
        db.prepare(`UPDATE chat_messages SET message = ?, updated_at = datetime('now') WHERE id = ?`).run(text, messageId);
        broadcastChatRoom(existing.room_id, { type: 'chat:edited', roomId: existing.room_id, messageId, message: text });
        return;
      }

      if (type === 'chat:delete') {
        const messageId = String(msg.messageId || '');
        const existing = db.prepare('SELECT room_id, sender_id FROM chat_messages WHERE id = ?').get(messageId) as { room_id: string; sender_id: string } | undefined;
        if (!existing) return;
        if (existing.sender_id !== conn.user.id && !['teacher', 'school_admin', 'global_admin'].includes(conn.user.role)) return;
        db.prepare(`UPDATE chat_messages SET deleted_at = datetime('now'), message = '[Message removed]' WHERE id = ?`).run(messageId);
        broadcastChatRoom(existing.room_id, { type: 'chat:deleted', roomId: existing.room_id, messageId });
        return;
      }

      // Live classroom
      if (type === 'class:join') {
        const liveClassId = String(msg.liveClassId || '');
        const lc = db.prepare('SELECT * FROM live_classes WHERE id = ?').get(liveClassId) as Record<string, unknown> | undefined;
        if (!lc) {
          send(ws, { type: 'class:error', error: 'Live class not found.' });
          return;
        }
        if (conn.user.role !== 'global_admin' && lc.school_id !== conn.user.school_id) {
          send(ws, { type: 'class:error', error: 'You do not have permission to join this classroom.' });
          return;
        }
        if (lc.status === 'ended') {
          send(ws, { type: 'class:error', error: 'This live class has ended.' });
          return;
        }
        if (conn.user.role === 'student' && lc.status === 'scheduled') {
          send(ws, { type: 'class:error', error: 'This class has not started yet. Please wait for your teacher.' });
          return;
        }
        if (conn.user.role === 'student' && Number(lc.is_locked) === 1) {
          send(ws, { type: 'class:error', error: 'This classroom is currently locked by the teacher.' });
          return;
        }

        const existingRow = db.prepare('SELECT id, rejoin_count FROM live_class_participants WHERE live_class_id = ? AND user_id = ?').get(liveClassId, conn.user.id) as
          | { id: string; rejoin_count: number }
          | undefined;
        let rowId: string;
        if (existingRow) {
          rowId = existingRow.id;
          db.prepare(`
            UPDATE live_class_participants
            SET connection_status = 'connected', rejoin_count = ?
            WHERE id = ?
          `).run(existingRow.rejoin_count + 1, rowId);
        } else {
          rowId = newId('lcp');
          db.prepare(`
            INSERT INTO live_class_participants (id, live_class_id, user_id, joined_at, connection_status)
            VALUES (?, ?, ?, datetime('now'), 'connected')
          `).run(rowId, liveClassId, conn.user.id);
        }

        conn.liveClassId = liveClassId;
        conn.participantRowId = rowId;
        conn.joinedAtMs = Date.now();

        broadcastLiveClass(liveClassId, {
          type: 'class:roster',
          liveClassId,
          participants: getLiveRoster(liveClassId),
        });
        return;
      }

      if (type === 'class:leave') {
        finalizeAttendance(conn);
        return;
      }

      if (type === 'class:raise_hand' && conn.liveClassId && conn.participantRowId) {
        const raised = msg.raised ? 1 : 0;
        db.prepare('UPDATE live_class_participants SET hand_raised = ? WHERE id = ?').run(raised, conn.participantRowId);
        broadcastLiveClass(conn.liveClassId, {
          type: 'class:roster',
          liveClassId: conn.liveClassId,
          participants: getLiveRoster(conn.liveClassId),
        });
        return;
      }

      // Teacher/Admin moderation controls
      if (['class:mute_all', 'class:mute_student', 'class:lock', 'class:chat_toggle', 'class:recording_toggle', 'class:remove_participant', 'class:end'].includes(type)) {
        if (!conn.liveClassId) return;
        if (!['teacher', 'school_admin', 'global_admin'].includes(conn.user.role)) {
          send(ws, { type: 'error', error: 'Only teachers or administrators can moderate live classes.' });
          return;
        }
        const liveClassId = conn.liveClassId;
        if (type === 'class:mute_all') {
          db.prepare('UPDATE live_class_participants SET is_muted = 1 WHERE live_class_id = ? AND user_id != ?').run(liveClassId, conn.user.id);
          db.prepare('UPDATE live_classes SET allow_student_mic = 0 WHERE id = ?').run(liveClassId);
          broadcastLiveClass(liveClassId, { type: 'class:moderation', action: 'mute_all' });
          broadcastLiveClass(liveClassId, { type: 'class:roster', liveClassId, participants: getLiveRoster(liveClassId) });
        } else if (type === 'class:mute_student') {
          const targetId = String(msg.userId || '');
          const muted = msg.muted ? 1 : 0;
          db.prepare('UPDATE live_class_participants SET is_muted = ? WHERE live_class_id = ? AND user_id = ?').run(muted, liveClassId, targetId);
          broadcastLiveClass(liveClassId, { type: 'class:moderation', action: 'mute_student', targetId, muted: Boolean(muted) });
          broadcastLiveClass(liveClassId, { type: 'class:roster', liveClassId, participants: getLiveRoster(liveClassId) });
        } else if (type === 'class:lock') {
          const locked = msg.locked ? 1 : 0;
          db.prepare('UPDATE live_classes SET is_locked = ? WHERE id = ?').run(locked, liveClassId);
          broadcastLiveClass(liveClassId, { type: 'class:moderation', action: 'lock', locked: Boolean(locked) });
        } else if (type === 'class:chat_toggle') {
          const enabled = msg.enabled ? 1 : 0;
          db.prepare('UPDATE live_classes SET chat_enabled = ? WHERE id = ?').run(enabled, liveClassId);
          broadcastLiveClass(liveClassId, { type: 'class:moderation', action: 'chat_toggle', enabled: Boolean(enabled) });
        } else if (type === 'class:recording_toggle') {
          const recording = msg.recording ? 1 : 0;
          db.prepare('UPDATE live_classes SET is_recording = ? WHERE id = ?').run(recording, liveClassId);
          broadcastLiveClass(liveClassId, { type: 'class:moderation', action: 'recording_toggle', recording: Boolean(recording) });
        } else if (type === 'class:remove_participant') {
          const targetId = String(msg.userId || '');
          db.prepare(`UPDATE live_class_participants SET connection_status = 'removed', left_at = datetime('now') WHERE live_class_id = ? AND user_id = ?`).run(liveClassId, targetId);
          broadcastLiveClass(liveClassId, { type: 'class:moderation', action: 'removed', targetId });
          broadcastLiveClass(liveClassId, { type: 'class:roster', liveClassId, participants: getLiveRoster(liveClassId) });
        } else if (type === 'class:end') {
          db.prepare(`UPDATE live_classes SET status = 'ended', actual_end = datetime('now'), is_recording = 0 WHERE id = ?`).run(liveClassId);
          broadcastLiveClass(liveClassId, { type: 'class:ended', liveClassId });
        }
        return;
      }

      // WebRTC signaling relay (for peer-to-peer mesh / SFU handshakes)
      if (['webrtc:offer', 'webrtc:answer', 'webrtc:ice'].includes(type) && conn.liveClassId) {
        broadcastLiveClass(conn.liveClassId, { ...msg, fromUserId: conn.user.id }, conn.user.id);
      }
    });

    ws.on('close', () => {
      if (conn) {
        finalizeAttendance(conn);
        clients.delete(conn);
      }
    });
  });
}
