import { useEffect, useRef, useState } from 'react';
import { Send, Search, Flag, Trash2, Reply, X, MessageSquare } from 'lucide-react';
import { api, createWsUrl, getAuthToken } from '../lib/api';
import type { UserProfile } from '../types';
import { EmptyState } from './ui';

interface ChatRoom {
  id: string;
  room_name: string;
  room_type: string;
  course_title?: string;
  member_count: number;
  message_count: number;
}

interface ChatMsg {
  id: string;
  room_id: string;
  sender_id: string;
  sender_name: string;
  sender_role: string;
  message: string;
  is_announcement: number;
  created_at: string;
  deleted_at?: string | null;
}

export function ChatRoomsPanel({
  user,
  onToast,
}: {
  user: UserProfile;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeRoom, setActiveRoom] = useState<ChatRoom | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMsg | null>(null);
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeRoomRef = useRef<string | null>(null);

  useEffect(() => {
    api<{ rooms: ChatRoom[] }>('/chat/rooms')
      .then((res) => {
        setRooms(res.rooms || []);
        if (res.rooms?.length > 0) setActiveRoom(res.rooms[0]);
      })
      .catch(() => undefined);

    const ws = new WebSocket(createWsUrl());
    wsRef.current = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token: getAuthToken() }));
    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'auth:ok') {
          setConnected(true);
          if (activeRoomRef.current) {
            ws.send(JSON.stringify({ type: 'chat:join', roomId: activeRoomRef.current }));
          }
        } else if (msg.type === 'chat:message' && msg.roomId === activeRoomRef.current) {
          setMessages((prev) => [...prev, msg.message]);
        } else if (msg.type === 'chat:deleted' && msg.roomId === activeRoomRef.current) {
          setMessages((prev) =>
            prev.map((m) => (m.id === msg.messageId ? { ...m, message: '[Message removed]', deleted_at: new Date().toISOString() } : m))
          );
        }
      } catch {
        // Ignore
      }
    };
    ws.onclose = () => setConnected(false);
    return () => ws.close();
  }, []);

  useEffect(() => {
    if (!activeRoom) return;
    activeRoomRef.current = activeRoom.id;
    api<{ messages: ChatMsg[] }>(`/chat/rooms/${activeRoom.id}/messages`)
      .then((res) => setMessages(res.messages || []))
      .catch(() => undefined);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'chat:join', roomId: activeRoom.id }));
    }
  }, [activeRoom]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages]);

  function send(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoom || !text.trim() || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'chat:send',
        roomId: activeRoom.id,
        message: text.trim(),
        replyToId: replyTo?.id || null,
      })
    );
    setText('');
    setReplyTo(null);
  }

  async function report(id: string) {
    await api(`/chat/messages/${id}/report`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Reported from messages' }),
    }).catch(() => undefined);
    onToast('success', 'Message flagged for moderator review.');
  }

  const visibleMessages = search.trim()
    ? messages.filter((m) => m.message.toLowerCase().includes(search.toLowerCase()) || m.sender_name.toLowerCase().includes(search.toLowerCase()))
    : messages;

  if (rooms.length === 0) {
    return (
      <EmptyState
        title="No chat rooms available"
        description="Course discussion rooms and live class channels appear here as soon as you are enrolled."
      />
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden grid md:grid-cols-12 min-h-[520px]">
      <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 flex flex-col">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Authorized Rooms</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">{connected ? 'Real-time connected' : 'Connecting...'}</p>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto">
          {rooms.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setActiveRoom(r)}
              className={`w-full text-left px-4 py-3 transition-colors ${
                activeRoom?.id === r.id ? 'bg-blue-50 dark:bg-blue-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{r.room_name}</p>
              <p className="text-[11px] text-slate-500 capitalize mt-0.5">
                {r.room_type.replace(/_/g, ' ')} · {r.message_count} messages
              </p>
            </button>
          ))}
        </div>
      </div>

      <div className="md:col-span-8 flex flex-col min-h-[420px]">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquare className="h-4 w-4 text-blue-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{activeRoom?.room_name}</p>
              <p className="text-[11px] text-slate-500 truncate">{activeRoom?.course_title || 'Institutional Room'}</p>
            </div>
          </div>
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search messages..."
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-3 py-1 text-xs focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-slate-50/40 dark:bg-slate-950/30 max-h-[380px]">
          {visibleMessages.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-10">No messages in this room yet.</p>
          ) : (
            visibleMessages.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl border p-3 text-xs ${
                  m.sender_id === user.id
                    ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900 ml-8'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 mr-8'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {m.sender_name}{' '}
                    <span className="font-normal text-slate-500 capitalize">· {m.sender_role.replace(/_/g, ' ')}</span>
                  </span>
                  <div className="flex items-center gap-1.5 text-slate-400">
                    {!m.deleted_at && (
                      <button type="button" onClick={() => setReplyTo(m)} className="hover:text-blue-600" title="Reply">
                        <Reply className="h-3 w-3" />
                      </button>
                    )}
                    {(m.sender_id === user.id || ['teacher', 'school_admin', 'global_admin'].includes(user.role)) && !m.deleted_at && (
                      <button
                        type="button"
                        onClick={() => wsRef.current?.send(JSON.stringify({ type: 'chat:delete', messageId: m.id }))}
                        className="hover:text-rose-600"
                        title="Delete"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                    {m.sender_id !== user.id && !m.deleted_at && (
                      <button type="button" onClick={() => report(m.id)} className="hover:text-amber-600" title="Report">
                        <Flag className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
                <p className={`mt-1 leading-relaxed ${m.deleted_at ? 'italic text-slate-400' : 'text-slate-700 dark:text-slate-200'}`}>
                  {m.message}
                </p>
                <p className="mt-1 text-[10px] text-slate-400 tabular-nums">{m.created_at?.slice(0, 16).replace('T', ' ')}</p>
              </div>
            ))
          )}
        </div>

        <form onSubmit={send} className="p-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          {replyTo && (
            <div className="flex items-center justify-between text-[11px] bg-slate-100 dark:bg-slate-800 px-3 py-1 rounded-lg">
              <span className="truncate">Replying to {replyTo.sender_name}: {replyTo.message}</span>
              <button type="button" onClick={() => setReplyTo(null)}>
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
          <div className="flex gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write a message..."
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs focus:outline-none focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={!text.trim()}
              className="rounded-lg bg-blue-600 px-4 text-white hover:bg-blue-700 disabled:opacity-50"
              aria-label="Send"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
