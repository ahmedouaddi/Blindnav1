import { type FormEvent, useState } from 'react';
import { Check, Copy, ExternalLink, Loader2, MapPin, Send, Volume2 } from 'lucide-react';
import type { AssistMessage, GpsState } from '../types';
import { buildGoogleMapsShareUrl } from '../utils/geo';

interface AssistPanelProps {
  gps: GpsState;
  messages: AssistMessage[];
  loading: boolean;
  onAsk: (question: string, mode?: 'assist' | 'where_am_i') => void;
  onSpeakText: (text: string) => void;
}

export function AssistPanel({
  gps,
  messages,
  loading,
  onAsk,
  onSpeakText,
}: AssistPanelProps) {
  const [input, setInput] = useState('');
  const [copied, setCopied] = useState(false);

  const quickQuestions: Array<{ label: string; prompt: string; mode?: 'assist' | 'where_am_i' }> = [
    {
      label: 'Where am I right now?',
      prompt: 'Where am I right now? Give the nearest street, neighborhood, and 2 or 3 landmarks around me.',
      mode: 'where_am_i',
    },
    {
      label: 'Describe nearby landmarks',
      prompt: 'Describe the main recognizable landmarks, corners, and entrances right around my current GPS position.',
    },
    {
      label: 'Nearest bus or train stop',
      prompt: 'What is the closest public transit stop to my current location and which way is it?',
    },
    {
      label: 'Closest open pharmacy',
      prompt: 'What is the nearest open pharmacy to my current location?',
    },
  ];

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q || loading) return;
    setInput('');
    onAsk(q, 'assist');
  };

  const handleShareLocation = async () => {
    if (!gps.position) return;
    const url = buildGoogleMapsShareUrl(gps.position);
    const message = `My current GPS location on Google Maps: ${url}`;
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      onSpeakText('Your GPS location link has been copied to the clipboard.');
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      onSpeakText(
        'I could not copy the link. Open Google Maps from the compass screen and it will show where you are.'
      );
    }
  };

  return (
    <div className="flex flex-col h-full min-h-[420px] space-y-4">
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold text-[var(--fg)]">Orientation Assistant</h1>
            <p className="mt-1 text-sm text-[var(--fg-muted)]">
              Live spoken answers about where you are: the street, the area, and how far your places are.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleShareLocation()}
          disabled={!gps.position}
          className="w-full min-h-[50px] px-4 rounded-xl bg-[var(--surface-elevated)] border-2 border-[var(--border-strong)] text-sm font-bold text-[var(--fg)] flex items-center justify-center gap-2 hover:bg-[var(--surface-hover)] disabled:opacity-40 transition-colors"
        >
          {copied ? (
            <>
              <Check className="w-5 h-5 text-[var(--success)]" aria-hidden="true" />
              Location Link Copied
            </>
          ) : (
            <>
              <Copy className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
              Copy My GPS Share Link
            </>
          )}
        </button>
      </div>

      {/* Conversation thread */}
      <div className="flex-1 overflow-y-auto space-y-3 pr-1" aria-live="polite">
        {messages.length === 0 && (
          <div className="space-y-2">
            <p className="text-sm font-bold text-[var(--fg-muted)]">Quick spoken queries</p>
            {quickQuestions.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => onAsk(item.prompt, item.mode)}
                disabled={loading}
                className="w-full min-h-[52px] text-left px-4 py-3 rounded-xl bg-[var(--surface-elevated)] border-2 border-[var(--border)] text-base font-bold text-[var(--fg)] hover:border-[var(--accent)] transition-colors"
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={
              msg.role === 'user'
                ? 'ml-6 p-3.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-fg)] text-base font-bold'
                : `mr-2 p-4 rounded-2xl border-2 space-y-3 ${
                    msg.error
                      ? 'bg-[var(--danger-bg)] border-[var(--danger)] text-[var(--danger)]'
                      : 'bg-[var(--surface-elevated)] border-[var(--border-strong)] text-[var(--fg)]'
                  }`
            }
          >
            <p className="text-base leading-relaxed whitespace-pre-wrap">{msg.text}</p>

            {msg.role === 'assistant' && !msg.error && (
              <div className="pt-2 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSpeakText(msg.text)}
                  className="min-h-[44px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm font-bold text-[var(--fg)] inline-flex items-center gap-1.5 hover:bg-[var(--surface-hover)]"
                >
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                  Read Aloud
                </button>
              </div>
            )}

            {msg.places && msg.places.length > 0 && (
              <div className="pt-2 border-t border-[var(--border)] space-y-2">
                <p className="text-xs font-bold text-[var(--fg-muted)]">
                  Verified Google Maps places
                </p>
                <ul className="space-y-1.5">
                  {msg.places.map((p) => (
                    <li
                      key={p.url}
                      className="rounded-xl bg-[var(--surface)] border border-[var(--border)] px-3 py-2.5"
                    >
                      <a
                        href={p.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 text-sm font-bold text-[var(--info)] hover:underline"
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <MapPin className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{p.name}</span>
                        </span>
                        <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </a>
                      {p.reviewSnippets.length > 0 && (
                        <p className="mt-1 text-xs text-[var(--fg-muted)] leading-snug line-clamp-2">
                          “{p.reviewSnippets[0]}”
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="p-4 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border)] flex items-center gap-3 text-base text-[var(--fg-muted)]">
            <Loader2 className="w-5 h-5 animate-spin text-[var(--accent)]" aria-hidden="true" />
            Checking live Google Maps data…
          </div>
        )}
      </div>

      {/* Input form */}
      <form onSubmit={handleSubmit} className="pt-3 border-t-2 border-[var(--border)] flex items-center gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about what is around you…"
          aria-label="Ask the orientation assistant"
          maxLength={800}
          className="flex-1 min-h-[52px] px-4 text-base bg-[var(--surface-elevated)] text-[var(--fg)] border-2 border-[var(--border)] rounded-xl placeholder:text-[var(--fg-muted)]/70 focus:border-[var(--accent)] focus:outline-none"
        />
        <button
          type="submit"
          disabled={!input.trim() || loading}
          aria-label="Send question"
          className="min-h-[52px] px-5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] font-bold text-base inline-flex items-center gap-2 disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          <Send className="w-5 h-5" aria-hidden="true" />
          Ask
        </button>
      </form>
    </div>
  );
}
