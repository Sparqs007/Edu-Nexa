import { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  X,
  Send,
  Plus,
  History,
  Copy,
  Check,
  ThumbsUp,
  ThumbsDown,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import type { UserRole } from '../types';

interface AiMessage {
  id: string;
  sender_type: 'user' | 'assistant';
  message: string;
  created_at?: string;
}

interface ConversationSummary {
  id: string;
  module: string;
  updated_at: string;
}

function getPromptSuggestions(role: UserRole, activeModule: string): string[] {
  if (role === 'student') {
    if (activeModule === 'courses' || activeModule === 'recorded_lectures') {
      return [
        'Explain this topic in simple step-by-step terms.',
        'Create 5 practice revision questions for me.',
        'Build a short study plan for my upcoming test.',
      ];
    }
    return [
      'Summarize what I should focus on this week.',
      'Explain how to prepare a trial balance.',
      'What topics should I revise before my examination?',
    ];
  }
  if (role === 'teacher') {
    if (activeModule === 'examinations') {
      return [
        'Suggest 5 multiple-choice questions on Financial Accounting.',
        'Draft a clear rubric for an essay assessment.',
        'How can I balance easy, medium, and hard questions?',
      ];
    }
    return [
      'Draft a lesson plan outline for next week.',
      'Suggest constructive feedback for students below 50%.',
      'Summarize strategies to boost class attendance.',
    ];
  }
  if (role === 'parent') {
    return [
      'How is my child performing this term?',
      'Which subjects need extra attention at home?',
      'Summarize attendance and any pending fees.',
    ];
  }
  if (role === 'school_admin') {
    if (activeModule === 'results') {
      return [
        'Summarize our current school academic performance.',
        'Which areas require immediate intervention?',
        'Draft a parent notice about upcoming examinations.',
      ];
    }
    return [
      'Analyze fee collection and outstanding balances.',
      'Highlight attendance patterns across classes.',
      'Draft a concise end-of-term school announcement.',
    ];
  }
  // global_admin
  return [
    'Summarize platform revenue and subscription status.',
    'Which institutions are on free trials or near limits?',
    'Draft an operational summary of open support tickets.',
  ];
}

export function AiAssistantWidget({
  role,
  activeModule,
  onToast,
}: {
  role: UserRole;
  activeModule: string;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, 'up' | 'down'>>({});
  const scrollRef = useRef<HTMLDivElement>(null);

  const suggestions = getPromptSuggestions(role, activeModule);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  async function loadHistory() {
    try {
      const data = await api<{ conversations: ConversationSummary[] }>('/ai/conversations');
      setConversations(data.conversations || []);
    } catch {
      // Ignore silently if unavailable
    }
  }

  async function openConversation(id: string) {
    setErrorText('');
    setLoading(true);
    try {
      const data = await api<{ messages: AiMessage[] }>(`/ai/conversations/${id}/messages`);
      setConversationId(id);
      setMessages(data.messages || []);
      setShowHistory(false);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to load conversation.');
    } finally {
      setLoading(false);
    }
  }

  function startNewConversation() {
    setConversationId(undefined);
    setMessages([]);
    setErrorText('');
    setShowHistory(false);
  }

  async function sendMessage(textOverride?: string) {
    const text = (textOverride ?? input).trim();
    if (!text || loading) return;
    setErrorText('');
    setInput('');
    const userMsg: AiMessage = {
      id: `local-${Date.now()}`,
      sender_type: 'user',
      message: text,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);
    try {
      const data = await api<{ reply: string; conversationId?: string }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: text,
          module: activeModule,
          conversationId,
        }),
      });
      if (data.conversationId) {
        setConversationId(data.conversationId);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `asst-${Date.now()}`,
          sender_type: 'assistant',
          message: data.reply,
          created_at: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setErrorText(
        err instanceof Error
          ? err.message
          : 'The AI assistant is temporarily unavailable. All other EduNexa features remain fully operational.'
      );
    } finally {
      setLoading(false);
    }
  }

  function copyReply(id: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  }

  return (
    <div className="fixed bottom-5 right-5 z-40 print:hidden">
      {!open ? (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            loadHistory();
          }}
          className="inline-flex items-center gap-2 rounded-full bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 hover:bg-blue-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          aria-label="Open EduNexa AI Assistant"
        >
          <Sparkles className="h-4 w-4" />
          <span className="hidden sm:inline">AI Assistant</span>
        </button>
      ) : (
        <div className="w-[calc(100vw-2.5rem)] sm:w-[400px] h-[540px] max-h-[82vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between gap-2 bg-blue-600 px-4 py-3 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold leading-tight truncate">EduNexa AI Assistant</p>
                <p className="text-[11px] text-blue-100 truncate">
                  {role.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} · {activeModule.replace(/_/g, ' ')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={startNewConversation}
                className="rounded-lg p-1.5 text-blue-100 hover:bg-blue-500/60 hover:text-white"
                title="New conversation"
                aria-label="New conversation"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !showHistory;
                  setShowHistory(next);
                  if (next) loadHistory();
                }}
                className="rounded-lg p-1.5 text-blue-100 hover:bg-blue-500/60 hover:text-white"
                title="Conversation history"
                aria-label="Conversation history"
              >
                <History className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-blue-100 hover:bg-blue-500/60 hover:text-white"
                aria-label="Close AI Assistant"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {showHistory ? (
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">
                Recent Conversations
              </p>
              {conversations.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                  No saved conversations yet.
                </p>
              ) : (
                conversations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => openConversation(c.id)}
                    className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-700 p-3 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <p className="text-xs font-semibold text-slate-900 dark:text-white capitalize">
                      {c.module.replace(/_/g, ' ')}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {c.updated_at}
                    </p>
                  </button>
                ))
              )}
            </div>
          ) : (
            <>
              <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/40">
                {messages.length === 0 && (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        Role-aware assistance
                      </p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Responses use only your authorized workspace records and respect school permissions and active examination restrictions.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Suggested prompts
                      </p>
                      {suggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => sendMessage(s)}
                          className="w-full text-left rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:border-blue-400 hover:text-blue-700 dark:hover:text-blue-400 transition-colors"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.sender_type === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                        m.sender_type === 'user'
                          ? 'bg-blue-600 text-white rounded-br-sm'
                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 rounded-bl-sm'
                      }`}
                    >
                      {m.message}
                    </div>
                    {m.sender_type === 'assistant' && (
                      <div className="mt-1 flex items-center gap-1.5 px-1 text-slate-400">
                        <button
                          type="button"
                          onClick={() => copyReply(m.id, m.message)}
                          className="p-1 hover:text-slate-700 dark:hover:text-slate-200"
                          title="Copy response"
                          aria-label="Copy response"
                        >
                          {copiedId === m.id ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFeedback((prev) => ({ ...prev, [m.id]: 'up' }));
                            onToast('info', 'Thank you for rating this response.');
                          }}
                          className={`p-1 hover:text-emerald-600 ${feedback[m.id] === 'up' ? 'text-emerald-600' : ''}`}
                          title="Helpful"
                          aria-label="Helpful"
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFeedback((prev) => ({ ...prev, [m.id]: 'down' }));
                            onToast('info', 'Feedback noted. Always verify critical academic decisions.');
                          }}
                          className={`p-1 hover:text-rose-600 ${feedback[m.id] === 'down' ? 'text-rose-600' : ''}`}
                          title="Needs improvement"
                          aria-label="Needs improvement"
                        >
                          <ThumbsDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}

                {loading && (
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 px-1">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                    Thinking...
                  </div>
                )}

                {errorText && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{errorText}</span>
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage();
                }}
                className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask about your courses, results, or operations..."
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="rounded-lg bg-blue-600 p-2 text-white hover:bg-blue-700 disabled:opacity-50"
                  aria-label="Send message"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </div>
  );
}
