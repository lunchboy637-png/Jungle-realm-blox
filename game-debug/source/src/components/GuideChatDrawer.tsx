import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, Trash2, X } from 'lucide-react';
import type { ChatMessage } from '../game/types';

export interface GuideContextPayload {
  biome: string;
  timeOfDay: string;
  cash: string;
  speed: string;
  shardsCollected: number;
  altitude: number;
  waterDepth: number;
  isUnderwater: boolean;
  mode: string;
  nearbyWildlife: string | null;
}

interface GuideChatDrawerProps {
  open: boolean;
  onClose: () => void;
  context: GuideContextPayload;
}

const QUICK_PROMPTS = [
  'How do I dive deep underwater?',
  'Where can I find manta rays and coral reefs?',
  'Where is the Grand Canopy Waterfall?',
  'Which wild animals live across land and sea?',
];

const INITIAL_MESSAGE: ChatMessage = {
  id: 'welcome-aria',
  role: 'assistant',
  text: 'Welcome to Emerald Resonance. I am Aria, your island guide. Ask me how to dive down into the deep coral reef trenches, where to spot manta rays, schooling fish, deer, tigers, or turtles, or how to reach Grand Canopy Falls.',
  timestamp: Date.now(),
  model: 'gemini-helium',
};

export function GuideChatDrawer({ open, onClose, context }: GuideChatDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_MESSAGE]);
  const [input, setInput] = useState('');
  const [model, setModel] = useState<'gemini-helium' | 'gemini-3.5-flash-lite'>('gemini-helium');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, open]);

  if (!open) return null;

  const sendPrompt = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: Date.now(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          context,
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string; model?: string };
      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'Unable to get a reply from Aria.');
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.reply!,
          timestamp: Date.now(),
          model: data.model ?? model,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error reaching the guide.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside
      className="fixed top-4 right-4 bottom-24 z-30 w-[min(370px,calc(100vw-2rem))] flex flex-col rounded-2xl bg-[#0a1520]/95 border border-emerald-400/35 shadow-2xl overflow-hidden"
      aria-label="Island Guide Chat"
    >
      <div className="flex items-center justify-between px-4 py-3 bg-[#0f2233] border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="w-4 h-4 text-emerald-300 shrink-0" />
          <div className="truncate">
            <h2 className="font-display text-sm font-bold text-white leading-tight">
              Aria · Island Guide
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              {context.biome} · {context.mode}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => {
              setMessages([INITIAL_MESSAGE]);
              setError(null);
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            title="Clear chat"
            aria-label="Clear conversation"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close guide chat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1 px-3 py-2 bg-[#08111a] border-b border-white/5">
        <button
          onClick={() => setModel('gemini-helium')}
          className={`flex-1 py-1 px-2 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
            model === 'gemini-helium'
              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
              : 'text-slate-400 hover:text-slate-200 border border-transparent'
          }`}
        >
          Helium Balanced
        </button>
        <button
          onClick={() => setModel('gemini-3.5-flash-lite')}
          className={`flex-1 py-1 px-2 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
            model === 'gemini-3.5-flash-lite'
              ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
              : 'text-slate-400 hover:text-slate-200 border border-transparent'
          }`}
        >
          Flash Lite Fast
        </button>
      </div>

      <div className="flex-1 overflow-y-auto game-scroll p-3.5 space-y-3">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[86%] rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#132535] text-slate-100 border border-white/10'
              }`}
            >
              {m.text}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="rounded-xl px-3.5 py-2 text-xs text-slate-300 bg-[#132535] border border-white/10">
              Aria is thinking...
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl px-3.5 py-2.5 text-xs text-rose-200 bg-rose-950/75 border border-rose-500/40">
            {error}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {messages.length <= 2 && (
        <div className="px-3 pb-2 flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              onClick={() => void sendPrompt(q)}
              disabled={loading}
              className="text-[11px] px-2.5 py-1 rounded-md bg-white/5 hover:bg-emerald-500/20 text-slate-300 hover:text-emerald-200 border border-white/10 transition-colors text-left"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt(input);
        }}
        className="flex items-center gap-2 p-3 bg-[#08111a] border-t border-white/10"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about waterfalls, wildlife, biomes..."
          disabled={loading}
          className="flex-1 px-3 py-2 rounded-lg bg-[#11202e] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="p-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 transition-colors shrink-0"
          aria-label="Send message"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </aside>
  );
}
