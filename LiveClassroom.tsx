import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  Hand,
  MessageSquare,
  Users,
  PhoneOff,
  Lock,
  Unlock,
  Circle,
  Send,
  Trash2,
  Edit3,
  Flag,
  Reply,
  Maximize2,
  Search,
  VolumeX,
  UserX,
  AlertCircle,
  Check,
  X,
} from 'lucide-react';
import { api, createWsUrl, formatDuration, getAuthToken } from '../lib/api';
import type { LiveClassItem, UserProfile } from '../types';
import { StatusText } from './ui';

interface Participant {
  id: string;
  user_id: string;
  full_name: string;
  role: string;
  connection_status: string;
  attendance_duration: number;
  hand_raised: number;
  is_muted: number;
}

interface ChatMessage {
  id: string;
  room_id: string;
  sender_id: string;
  sender_name: string;
  sender_role: string;
  reply_to_id?: string | null;
  message: string;
  is_announcement: number;
  created_at: string;
  updated_at?: string | null;
  deleted_at?: string | null;
}

export function LiveClassroom({
  liveClass,
  user,
  onExit,
  onToast,
}: {
  liveClass: LiveClassItem;
  user: UserProfile;
  onExit: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const isModerator = ['teacher', 'school_admin', 'global_admin'].includes(user.role);
  const [phase, setPhase] = useState<'prejoin' | 'active' | 'blocked'>('prejoin');
  const [blockMessage, setBlockMessage] = useState('');
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [mediaNotice, setMediaNotice] = useState('');
  const [isLocked, setIsLocked] = useState(Boolean(liveClass.is_locked));
  const [chatEnabled, setChatEnabled] = useState(liveClass.chat_enabled !== 0);
  const [isRecording, setIsRecording] = useState(Boolean(liveClass.is_recording));
  const [sideTab, setSideTab] = useState<'chat' | 'participants'>('chat');
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatSearch, setChatSearch] = useState('');
  const [asAnnouncement, setAsAnnouncement] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [wsConnected, setWsConnected] = useState(false);
  const [roomId, setRoomId] = useState<string | null>(liveClass.chat_room_id || null);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  // Countdown before scheduled start
  const [countdownText, setCountdownText] = useState('');
  useEffect(() => {
    function tick() {
      const startMs = new Date(liveClass.scheduled_start).getTime();
      const diff = Math.round((startMs - Date.now()) / 1000);
      if (diff <= 0) {
        setCountdownText('Session window is open');
      } else {
        setCountdownText(`Starts in ${formatDuration(diff)}`);
      }
    }
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [liveClass.scheduled_start]);

  // Request camera/mic preview gracefully
  useEffect(() => {
    let mounted = true;
    async function initMedia() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaNotice('Camera and microphone preview unavailable in this browser environment.');
        setCamOn(false);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        if (!mounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
      } catch {
        setMediaNotice('Microphone or camera permission was denied. You can still join with chat and audio output.');
        setCamOn(false);
        setMicOn(false);
      }
    }
    initMedia();
    return () => {
      mounted = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (localVideoRef.current && streamRef.current && !screenSharing) {
      localVideoRef.current.srcObject = streamRef.current;
    }
  }, [phase, screenSharing]);

  useEffect(() => {
    if (phase !== 'active') return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages]);

  async function enterClassroom() {
    try {
      const tokenRes = await api<{
        ok: boolean;
        liveClass: LiveClassItem;
      }>(`/live-classes/${liveClass.id}/join-token`, { method: 'POST' });

      // Teachers/admins starting a scheduled class mark it live automatically
      if (isModerator && tokenRes.liveClass.status === 'scheduled') {
        await api(`/live-classes/${liveClass.id}/status`, {
          method: 'POST',
          body: JSON.stringify({ action: 'start' }),
        });
      }

      const activeRoomId = tokenRes.liveClass.chat_room_id || liveClass.chat_room_id || null;
      setRoomId(activeRoomId);

      if (activeRoomId) {
        const hist = await api<{ messages: ChatMessage[] }>(`/chat/rooms/${activeRoomId}/messages`);
        setMessages(hist.messages || []);
      }

      // Connect WebSocket
      const ws = new WebSocket(createWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token: getAuthToken() }));
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'auth:ok') {
            setWsConnected(true);
            ws.send(JSON.stringify({ type: 'class:join', liveClassId: liveClass.id }));
            if (activeRoomId) {
              ws.send(JSON.stringify({ type: 'chat:join', roomId: activeRoomId }));
            }
          } else if (msg.type === 'class:error') {
            setBlockMessage(String(msg.error || 'Unable to join classroom.'));
            setPhase('blocked');
          } else if (msg.type === 'class:roster') {
            setParticipants(msg.participants || []);
          } else if (msg.type === 'class:ended') {
            onToast('info', 'This live class has ended.');
            cleanupAndExit();
          } else if (msg.type === 'class:moderation') {
            if (msg.action === 'mute_all' && !isModerator) {
              setMicOn(false);
              streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = false));
              onToast('info', 'The teacher muted all participants.');
            } else if (msg.action === 'mute_student' && msg.targetId === user.id) {
              setMicOn(!msg.muted);
              streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !msg.muted));
              onToast('info', msg.muted ? 'Your microphone was muted by the teacher.' : 'You may unmute your microphone now.');
            } else if (msg.action === 'lock') {
              setIsLocked(Boolean(msg.locked));
            } else if (msg.action === 'chat_toggle') {
              setChatEnabled(Boolean(msg.enabled));
            } else if (msg.action === 'recording_toggle') {
              setIsRecording(Boolean(msg.recording));
              onToast('info', msg.recording ? 'Class recording is now active.' : 'Class recording stopped.');
            } else if (msg.action === 'removed' && msg.targetId === user.id) {
              onToast('error', 'You have been removed from this classroom by the moderator.');
              cleanupAndExit();
            }
          } else if (msg.type === 'chat:message') {
            setMessages((prev) => [...prev, msg.message]);
          } else if (msg.type === 'chat:edited') {
            setMessages((prev) =>
              prev.map((m) => (m.id === msg.messageId ? { ...m, message: msg.message, updated_at: new Date().toISOString() } : m))
            );
          } else if (msg.type === 'chat:deleted') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === msg.messageId ? { ...m, message: '[Message removed]', deleted_at: new Date().toISOString() } : m
              )
            );
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => setWsConnected(false);
      setPhase('active');
    } catch (err) {
      setBlockMessage(err instanceof Error ? err.message : 'Unable to join this classroom.');
      setPhase('blocked');
    }
  }

  function cleanupAndExit() {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'class:leave' }));
      wsRef.current.close();
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    onExit();
  }

  function toggleMic() {
    const next = !micOn;
    setMicOn(next);
    streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = next));
  }

  function toggleCam() {
    const next = !camOn;
    setCamOn(next);
    streamRef.current?.getVideoTracks().forEach((t) => (t.enabled = next));
  }

  async function toggleScreenShare() {
    if (screenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setScreenSharing(false);
      if (localVideoRef.current && streamRef.current) {
        localVideoRef.current.srcObject = streamRef.current;
      }
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      onToast('info', 'Screen sharing is not supported in this browser.');
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenStreamRef.current = display;
      setScreenSharing(true);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = display;
      }
      display.getVideoTracks()[0]?.addEventListener('ended', () => {
        setScreenSharing(false);
        if (localVideoRef.current && streamRef.current) {
          localVideoRef.current.srcObject = streamRef.current;
        }
      });
    } catch {
      onToast('info', 'Screen share cancelled.');
    }
  }

  function toggleHand() {
    const next = !handRaised;
    setHandRaised(next);
    wsRef.current?.send(JSON.stringify({ type: 'class:raise_hand', raised: next }));
  }

  function sendMod(type: string, extra: Record<string, unknown> = {}) {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type, ...extra }));
    }
  }

  function handleEndClass() {
    sendMod('class:end');
    api(`/live-classes/${liveClass.id}/status`, {
      method: 'POST',
      body: JSON.stringify({ action: 'end' }),
    }).catch(() => undefined);
    cleanupAndExit();
  }

  function sendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatInput.trim() || !roomId || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    if (!chatEnabled && !isModerator) {
      onToast('error', 'Chat is currently disabled by the teacher.');
      return;
    }
    wsRef.current.send(
      JSON.stringify({
        type: 'chat:send',
        roomId,
        message: chatInput.trim(),
        replyToId: replyTo?.id || null,
        isAnnouncement: isModerator && asAnnouncement,
      })
    );
    setChatInput('');
    setReplyTo(null);
    setAsAnnouncement(false);
  }

  async function reportMsg(id: string) {
    try {
      await api(`/chat/messages/${id}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Flagged from live classroom chat' }),
      });
      onToast('success', 'Message reported for moderator review.');
    } catch {
      onToast('error', 'Unable to report message.');
    }
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.().catch(() => undefined);
    } else {
      document.exitFullscreen?.().catch(() => undefined);
    }
  }

  const filteredMessages = messages.filter((m) =>
    chatSearch.trim() ? m.message.toLowerCase().includes(chatSearch.toLowerCase()) || m.sender_name.toLowerCase().includes(chatSearch.toLowerCase()) : true
  );

  if (phase === 'blocked') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-8 text-center text-white">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/20 text-rose-400">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold">Classroom Unavailable</h2>
          <p className="mt-2 text-sm text-slate-300">{blockMessage}</p>
          <button
            type="button"
            onClick={cleanupAndExit}
            className="mt-6 inline-flex items-center rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'prejoin') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950 p-4">
        <div className="w-full max-w-4xl rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden shadow-2xl grid md:grid-cols-12">
          <div className="md:col-span-7 bg-slate-950 p-6 flex flex-col justify-between gap-4">
            <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-800 border border-slate-700">
              {camOn ? (
                <video ref={localVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
              ) : (
                <img
                  src="/src/assets/images/edunexa_live_lecture_1797934100126.jpg"
                  alt="Classroom preview"
                  className="w-full h-full object-cover opacity-50"
                />
              )}
              {!camOn && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-sm font-medium text-white bg-slate-900/75 px-4 py-2 rounded-lg">
                    Camera Off · Audio Only Ready
                  </span>
                </div>
              )}
            </div>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={toggleMic}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold ${
                  micOn ? 'bg-slate-800 text-white hover:bg-slate-700' : 'bg-rose-600 text-white'
                }`}
              >
                {micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                {micOn ? 'Mic On' : 'Mic Off'}
              </button>
              <button
                type="button"
                onClick={toggleCam}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold ${
                  camOn ? 'bg-slate-800 text-white hover:bg-slate-700' : 'bg-rose-600 text-white'
                }`}
              >
                {camOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                {camOn ? 'Camera On' : 'Camera Off'}
              </button>
            </div>
            {mediaNotice && <p className="text-xs text-amber-300 text-center">{mediaNotice}</p>}
          </div>
          <div className="md:col-span-5 p-6 flex flex-col justify-between text-white">
            <div>
              <p className="text-xs font-medium text-blue-400">{liveClass.course_title}</p>
              <h2 className="mt-1 text-xl font-bold leading-snug">{liveClass.title}</h2>
              <p className="mt-2 text-xs text-slate-400 leading-relaxed">{liveClass.description || 'Scheduled live classroom session.'}</p>
              <div className="mt-5 space-y-2 border-t border-slate-800 pt-4 text-xs text-slate-300">
                <p>Instructor: <span className="text-white font-medium">{liveClass.teacher_name}</span></p>
                <p>Status: <StatusText status={liveClass.status} /></p>
                <p>Timezone: <span className="text-white font-medium">{liveClass.timezone || 'Africa/Lagos'}</span></p>
                <p className="text-blue-300 font-medium tabular-nums">{countdownText}</p>
              </div>
              <p className="mt-4 text-[11px] text-slate-400">
                Attendance duration is automatically recorded from your real-time connection while inside the classroom.
              </p>
            </div>
            <div className="mt-6 flex flex-col gap-2">
              <button
                type="button"
                onClick={enterClassroom}
                className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                {isModerator && liveClass.status === 'scheduled' ? 'Start & Enter Classroom' : 'Join Classroom'}
              </button>
              <button
                type="button"
                onClick={cleanupAndExit}
                className="w-full rounded-lg border border-slate-700 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-800 bg-slate-900 px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="font-semibold text-white truncate">{liveClass.title}</span>
            <span>·</span>
            <span className="truncate">{liveClass.course_title}</span>
            <span>·</span>
            <span className="tabular-nums">{formatDuration(elapsedSec)}</span>
            {isRecording && (
              <>
                <span>·</span>
                <span className="text-rose-400 font-semibold">Recording Active</span>
              </>
            )}
            {isLocked && (
              <>
                <span>·</span>
                <span className="text-amber-400 font-semibold">Locked</span>
              </>
            )}
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {wsConnected ? 'Live connection active' : 'Reconnecting to classroom...'} · {participants.length || 1} participant(s)
          </p>
        </div>
        <button
          type="button"
          onClick={toggleFullscreen}
          className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
          title="Toggle full screen"
          aria-label="Toggle full screen"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Video Stage */}
        <div className="flex-1 min-h-0 p-4 flex flex-col gap-3">
          <div className="flex-1 min-h-[240px] relative rounded-2xl overflow-hidden border border-slate-800 bg-slate-900">
            {camOn || screenSharing ? (
              <video ref={localVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
            ) : (
              <img
                src="/src/assets/images/edunexa_live_lecture_1797934100126.jpg"
                alt="Live lecture view"
                className="w-full h-full object-cover opacity-80"
              />
            )}
            <div className="absolute bottom-3 left-3 rounded-lg bg-slate-950/75 px-3 py-1.5 text-xs font-medium text-white">
              {screenSharing ? `${user.full_name} (Presenting Screen)` : `${user.full_name} · ${user.role.replace(/_/g, ' ')}`}
            </div>
            {handRaised && (
              <div className="absolute top-3 right-3 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 flex items-center gap-1.5">
                <Hand className="h-3.5 w-3.5" /> Hand Raised
              </div>
            )}
          </div>

          {/* Participant Strip */}
          {participants.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {participants.map((p) => (
                <div
                  key={p.id}
                  className="shrink-0 w-36 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs"
                >
                  <p className="font-medium text-white truncate">{p.full_name}</p>
                  <p className="text-[11px] text-slate-400 capitalize mt-0.5">
                    {p.role.replace(/_/g, ' ')}
                    {p.hand_raised ? ' · Raised hand' : ''}
                    {p.is_muted ? ' · Muted' : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Sidebar: Chat / Participants */}
        <div className="w-full lg:w-[340px] border-t lg:border-t-0 lg:border-l border-slate-800 bg-slate-900 flex flex-col max-h-[42vh] lg:max-h-none">
          <div className="flex border-b border-slate-800">
            <button
              type="button"
              onClick={() => setSideTab('chat')}
              className={`flex-1 py-3 text-xs font-semibold flex items-center justify-center gap-1.5 ${
                sideTab === 'chat' ? 'border-b-2 border-blue-500 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" /> Class Chat
            </button>
            <button
              type="button"
              onClick={() => setSideTab('participants')}
              className={`flex-1 py-3 text-xs font-semibold flex items-center justify-center gap-1.5 ${
                sideTab === 'participants' ? 'border-b-2 border-blue-500 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" /> Participants ({participants.length})
            </button>
          </div>

          {sideTab === 'chat' ? (
            <>
              <div className="p-2.5 border-b border-slate-800">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={chatSearch}
                    onChange={(e) => setChatSearch(e.target.value)}
                    placeholder="Search messages..."
                    className="w-full rounded-lg bg-slate-800 border border-slate-700 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
              <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {filteredMessages.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-8">No messages yet. Start the discussion.</p>
                ) : (
                  filteredMessages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-xl p-2.5 text-xs border ${
                        m.is_announcement
                          ? 'bg-blue-950/60 border-blue-700/60'
                          : 'bg-slate-800/70 border-slate-700/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white truncate">
                          {m.sender_name}
                          {m.is_announcement ? ' · Announcement' : ''}
                        </span>
                        <div className="flex items-center gap-1 text-slate-400">
                          {!m.deleted_at && (
                            <button
                              type="button"
                              onClick={() => setReplyTo(m)}
                              className="p-0.5 hover:text-white"
                              title="Reply"
                            >
                              <Reply className="h-3 w-3" />
                            </button>
                          )}
                          {m.sender_id === user.id && !m.deleted_at && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(m.id);
                                setEditingText(m.message);
                              }}
                              className="p-0.5 hover:text-white"
                              title="Edit"
                            >
                              <Edit3 className="h-3 w-3" />
                            </button>
                          )}
                          {(m.sender_id === user.id || isModerator) && !m.deleted_at && (
                            <button
                              type="button"
                              onClick={() => sendMod('chat:delete', { messageId: m.id })}
                              className="p-0.5 hover:text-rose-400"
                              title="Delete"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                          {m.sender_id !== user.id && !m.deleted_at && (
                            <button
                              type="button"
                              onClick={() => reportMsg(m.id)}
                              className="p-0.5 hover:text-amber-400"
                              title="Report"
                            >
                              <Flag className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      {editingId === m.id ? (
                        <div className="mt-1.5 flex gap-1.5">
                          <input
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            className="flex-1 rounded bg-slate-900 px-2 py-1 text-xs text-white border border-slate-600"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (wsRef.current?.readyState === WebSocket.OPEN && editingText.trim()) {
                                wsRef.current.send(JSON.stringify({ type: 'chat:edit', messageId: m.id, message: editingText.trim() }));
                              }
                              setEditingId(null);
                            }}
                            className="p-1 rounded bg-blue-600 text-white"
                          >
                            <Check className="h-3 w-3" />
                          </button>
                          <button type="button" onClick={() => setEditingId(null)} className="p-1 rounded bg-slate-700 text-white">
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <p className={`mt-1 leading-relaxed ${m.deleted_at ? 'italic text-slate-500' : 'text-slate-200'}`}>
                          {m.message}
                        </p>
                      )}
                      <p className="mt-1 text-[10px] text-slate-500 tabular-nums">{m.created_at?.slice(11, 16) || ''}</p>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={sendChat} className="p-3 border-t border-slate-800 space-y-2">
                {replyTo && (
                  <div className="flex items-center justify-between rounded bg-slate-800 px-2.5 py-1 text-[11px] text-slate-300">
                    <span className="truncate">Replying to {replyTo.sender_name}</span>
                    <button type="button" onClick={() => setReplyTo(null)} className="text-slate-400 hover:text-white">
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}
                {isModerator && (
                  <label className="flex items-center gap-2 text-[11px] text-slate-400">
                    <input
                      type="checkbox"
                      checked={asAnnouncement}
                      onChange={(e) => setAsAnnouncement(e.target.checked)}
                    />
                    Post as classroom announcement
                  </label>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={chatInput}
                    disabled={!chatEnabled && !isModerator}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={!chatEnabled && !isModerator ? 'Chat disabled by teacher' : 'Type a message...'}
                    className="flex-1 rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={(!chatEnabled && !isModerator) || !chatInput.trim()}
                    className="rounded-lg bg-blue-600 px-3 text-white hover:bg-blue-700 disabled:opacity-50"
                    aria-label="Send chat message"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </form>
            </>
          ) : (
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {isModerator && (
                <div className="grid grid-cols-2 gap-2 pb-2 border-b border-slate-800">
                  <button
                    type="button"
                    onClick={() => sendMod('class:mute_all')}
                    className="rounded-lg bg-slate-800 px-2.5 py-2 text-[11px] font-semibold hover:bg-slate-700 flex items-center justify-center gap-1"
                  >
                    <VolumeX className="h-3.5 w-3.5" /> Mute All
                  </button>
                  <button
                    type="button"
                    onClick={() => sendMod('class:chat_toggle', { enabled: !chatEnabled })}
                    className="rounded-lg bg-slate-800 px-2.5 py-2 text-[11px] font-semibold hover:bg-slate-700"
                  >
                    {chatEnabled ? 'Disable Chat' : 'Enable Chat'}
                  </button>
                </div>
              )}
              {participants.map((p) => (
                <div key={p.id} className="rounded-xl bg-slate-800/70 border border-slate-700 p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{p.full_name}</p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {p.role.replace(/_/g, ' ')} · {formatDuration(p.attendance_duration)}
                      {p.hand_raised ? ' · Hand up' : ''}
                    </p>
                  </div>
                  {isModerator && p.user_id !== user.id && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => sendMod('class:mute_student', { userId: p.user_id, muted: !p.is_muted })}
                        className="rounded p-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200"
                        title={p.is_muted ? 'Allow speak' : 'Mute participant'}
                      >
                        {p.is_muted ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => sendMod('class:remove_participant', { userId: p.user_id })}
                        className="rounded p-1.5 bg-rose-900/60 hover:bg-rose-700 text-rose-200"
                        title="Remove participant"
                      >
                        <UserX className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Controls Bar */}
      <div className="border-t border-slate-800 bg-slate-900 px-4 py-3 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={toggleMic}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
            micOn ? 'bg-slate-800 text-white hover:bg-slate-700' : 'bg-rose-600 text-white'
          }`}
        >
          {micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          {micOn ? 'Mute' : 'Unmute'}
        </button>
        <button
          type="button"
          onClick={toggleCam}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
            camOn ? 'bg-slate-800 text-white hover:bg-slate-700' : 'bg-rose-600 text-white'
          }`}
        >
          {camOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
          {camOn ? 'Stop Video' : 'Start Video'}
        </button>
        <button
          type="button"
          onClick={toggleScreenShare}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
            screenSharing ? 'bg-blue-600 text-white' : 'bg-slate-800 text-white hover:bg-slate-700'
          }`}
        >
          <MonitorUp className="h-4 w-4" />
          {screenSharing ? 'Stop Share' : 'Share Screen'}
        </button>
        <button
          type="button"
          onClick={toggleHand}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
            handRaised ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-white hover:bg-slate-700'
          }`}
        >
          <Hand className="h-4 w-4" />
          {handRaised ? 'Lower Hand' : 'Raise Hand'}
        </button>

        {isModerator && (
          <>
            <button
              type="button"
              onClick={() => sendMod('class:lock', { locked: !isLocked })}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
                isLocked ? 'bg-amber-600 text-white' : 'bg-slate-800 text-white hover:bg-slate-700'
              }`}
            >
              {isLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
              {isLocked ? 'Unlock' : 'Lock'}
            </button>
            {liveClass.recording_enabled ? (
              <button
                type="button"
                onClick={() => sendMod('class:recording_toggle', { recording: !isRecording })}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
                  isRecording ? 'bg-rose-600 text-white' : 'bg-slate-800 text-white hover:bg-slate-700'
                }`}
              >
                <Circle className="h-3.5 w-3.5 fill-current" />
                {isRecording ? 'Stop Rec' : 'Record'}
              </button>
            ) : null}
          </>
        )}

        <button
          type="button"
          onClick={cleanupAndExit}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-700 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-600"
        >
          <PhoneOff className="h-4 w-4" /> Leave
        </button>

        {/* Strict PDF rule: ONLY teachers and authorized admins see End Class */}
        {isModerator && (
          <button
            type="button"
            onClick={handleEndClass}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
          >
            End Class
          </button>
        )}
      </div>
    </div>
  );
}
