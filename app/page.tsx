'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// Minimal typings for webkitSpeechRecognition
interface WindowWithSpeech extends Window {
  webkitSpeechRecognition?: any;
  SpeechRecognition?: any;
}

interface IntentResult {
  type:
    | 'call'
    | 'text'
    | 'navigate'
    | 'open'
    | 'search'
    | 'timer'
    | 'note_add'
    | 'notes_read'
    | 'notes_clear'
    | 'help'
    | 'unknown';
  description: string;
  payload?: Record<string, any>;
}

function useSpeech(): {
  supported: boolean;
  listening: boolean;
  transcript: string;
  start: () => void;
  stop: () => void;
} {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const recognitionRef = useRef<any | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const w = window as WindowWithSpeech;
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (SR) {
      setSupported(true);
      const recognition = new SR();
      recognition.lang = navigator.language || 'en-US';
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event: any) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i][0].transcript + ' ';
        }
        setTranscript(combined.trim());
      };
      recognition.onend = () => {
        setListening(false);
      };
      recognition.onerror = () => {
        setListening(false);
      };
      recognitionRef.current = recognition;
    } else {
      setSupported(false);
    }
  }, []);

  const start = useCallback(() => {
    if (!supported || !recognitionRef.current) return;
    setTranscript('');
    try {
      recognitionRef.current.start();
      setListening(true);
    } catch {
      // Start can throw if called too quickly; ignore
    }
  }, [supported]);

  const stop = useCallback(() => {
    if (!supported || !recognitionRef.current) return;
    try {
      recognitionRef.current.stop();
    } catch {
      // ignore
    }
    setListening(false);
  }, [supported]);

  return { supported, listening, transcript, start, stop };
}

function speak(text: string) {
  if (typeof window === 'undefined') return;
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.0;
  u.pitch = 1.0;
  u.lang = navigator.language || 'en-US';
  window.speechSynthesis?.speak(u);
}

function parseIntent(raw: string, contacts: Record<string, string>): IntentResult {
  const text = raw.trim().toLowerCase();
  if (!text) return { type: 'unknown', description: 'No input' };

  if (/^(help|\?)$/.test(text)) {
    return { type: 'help', description: 'Show available commands' };
  }

  // Call
  const callMatch = text.match(/^(call|dial)\s+(.+)/);
  if (callMatch) {
    const who = callMatch[2].trim();
    const normalized = who.replace(/\s|-/g, '');
    const number = contacts[who] || contacts[who.replace(/\s+/g, '')] || contacts[who.split(' ')[0]] || normalized;
    return { type: 'call', description: `Calling ${who}`, payload: { number } };
  }

  // Text
  const textMatch = text.match(/^(text|sms|message)\s+(\+?[\d\s-]+)\s+(.+)/);
  if (textMatch) {
    const number = textMatch[2].replace(/\s|-/g, '');
    const body = textMatch[3];
    return { type: 'text', description: `Texting ${number}: ${body}`, payload: { number, body } };
  }

  // Navigate
  const navMatch = text.match(/^(navigate to|directions to|take me to)\s+(.+)/);
  if (navMatch) {
    const place = navMatch[2];
    return { type: 'navigate', description: `Navigating to ${place}`, payload: { query: place } };
  }

  // Open
  const openMatch = text.match(/^(open|launch)\s+(.+)/);
  if (openMatch) {
    const app = openMatch[2];
    return { type: 'open', description: `Opening ${app}`, payload: { app } };
  }

  // Search
  const searchMatch = text.match(/^(search for|search)\s+(.+)/);
  if (searchMatch) {
    const q = searchMatch[2];
    return { type: 'search', description: `Searching for ${q}`, payload: { q } };
  }

  // Timer
  const timerMatch = text.match(/^(?:timer|set (?:a )?timer)\s+(\d+)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)?/);
  if (timerMatch) {
    const amount = parseInt(timerMatch[1], 10);
    const unit = (timerMatch[2] || 'seconds').toLowerCase();
    let ms = amount * 1000;
    if (unit.startsWith('min')) ms = amount * 60 * 1000;
    if (unit.startsWith('hour') || unit.startsWith('hr')) ms = amount * 60 * 60 * 1000;
    return { type: 'timer', description: `Timer set for ${amount} ${unit}`, payload: { ms, amount, unit } };
  }

  // Notes
  const noteMatch = text.match(/^(?:note|remember)\s+(.+)/);
  if (noteMatch) {
    const note = noteMatch[1];
    return { type: 'note_add', description: `Saved note: ${note}`, payload: { note } };
  }
  if (/^(read notes|show notes)$/.test(text)) {
    return { type: 'notes_read', description: 'Reading notes' };
  }
  if (/^(clear notes|delete notes)$/.test(text)) {
    return { type: 'notes_clear', description: 'Cleared notes' };
  }

  return { type: 'unknown', description: 'Unknown command' };
}

function openAppOrSite(app: string) {
  const key = app.toLowerCase().trim();
  const map: Record<string, string> = {
    youtube: 'https://www.youtube.com',
    'youtube music': 'https://music.youtube.com',
    maps: 'https://maps.google.com',
    google: 'https://www.google.com',
    gmail: 'https://mail.google.com',
    calendar: 'https://calendar.google.com',
    whatsapp: 'https://web.whatsapp.com',
    telegram: 'https://web.telegram.org',
    twitter: 'https://x.com',
    x: 'https://x.com',
    instagram: 'https://www.instagram.com',
    reddit: 'https://www.reddit.com',
    spotify: 'https://open.spotify.com',
    netflix: 'https://www.netflix.com',
    camera: '', // not available on web
  };
  const url = map[key] || (key.includes('.') ? `https://${key}` : `https://www.google.com/search?q=${encodeURIComponent(app)}`);
  if (!url) return false;
  window.open(url, '_blank', 'noopener,noreferrer');
  return true;
}

function telLink(number: string) {
  const tel = `tel:${number}`;
  window.location.href = tel;
}

function smsLink(number: string, body: string) {
  const link = `sms:${number}?body=${encodeURIComponent(body)}`;
  window.location.href = link;
}

function useLocalNotes() {
  const [notes, setNotes] = useState<string[]>([]);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem('assistant_notes');
      if (raw) setNotes(JSON.parse(raw));
    } catch {}
  }, []);
  const save = (next: string[]) => {
    setNotes(next);
    try { localStorage.setItem('assistant_notes', JSON.stringify(next)); } catch {}
  };
  return { notes, save };
}

export default function Page() {
  const { supported, listening, transcript, start, stop } = useSpeech();
  const [lastCommand, setLastCommand] = useState('');
  const [status, setStatus] = useState('Ready');
  const [intent, setIntent] = useState<IntentResult | null>(null);
  const [manual, setManual] = useState('');
  const [timerEndsAt, setTimerEndsAt] = useState<number | null>(null);
  const [remaining, setRemaining] = useState<number>(0);
  const intervalRef = useRef<any>(null);
  const { notes, save } = useLocalNotes();

  const contacts = useMemo<Record<string, string>>(
    () => ({
      mom: '+15555550100',
      dad: '+15555550101',
      home: '+15555550102',
      office: '+15555550103',
    }),
    []
  );

  useEffect(() => {
    if (!transcript) return;
    setLastCommand(transcript);
    const parsed = parseIntent(transcript, contacts);
    setIntent(parsed);
  }, [transcript, contacts]);

  useEffect(() => {
    if (!timerEndsAt) return;
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = setInterval(() => {
      const ms = Math.max(0, timerEndsAt - Date.now());
      setRemaining(ms);
      if (ms <= 0) {
        clearInterval(intervalRef.current);
        setTimerEndsAt(null);
        speak('Timer done');
        alert('? Timer done');
      }
    }, 200);
    return () => clearInterval(intervalRef.current);
  }, [timerEndsAt]);

  const run = useCallback(
    (text: string) => {
      if (!text.trim()) return;
      const result = parseIntent(text, contacts);
      setIntent(result);
      setLastCommand(text);
      setStatus(result.description);

      switch (result.type) {
        case 'help':
          speak('Here are some things you can say. Call a number. Text a number. Navigate to a place. Open YouTube. Search for cats. Set a timer for two minutes. Note buy milk.');
          break;
        case 'call': {
          const n = (result.payload?.number as string) || '';
          if (n) {
            speak(`Calling`);
            telLink(n);
          } else {
            speak('I could not find that contact');
          }
          break;
        }
        case 'text': {
          const n = result.payload?.number as string;
          const body = result.payload?.body as string;
          if (n && body) {
            speak('Opening your messages');
            smsLink(n, body);
          }
          break;
        }
        case 'navigate': {
          const q = result.payload?.query as string;
          const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
          speak(`Opening maps to ${q}`);
          window.open(url, '_blank', 'noopener,noreferrer');
          break;
        }
        case 'open': {
          const ok = openAppOrSite(String(result.payload?.app || ''));
          if (ok) speak('Opening');
          else speak('I cannot open that');
          break;
        }
        case 'search': {
          const q = result.payload?.q as string;
          const url = `https://www.google.com/search?q=${encodeURIComponent(q)}`;
          speak(`Searching for ${q}`);
          window.open(url, '_blank', 'noopener,noreferrer');
          break;
        }
        case 'timer': {
          const ms = Number(result.payload?.ms || 0);
          if (ms > 0) {
            setTimerEndsAt(Date.now() + ms);
            speak('Timer started');
          }
          break;
        }
        case 'note_add': {
          const note = String(result.payload?.note || '').trim();
          if (note) {
            const next = [note, ...notes].slice(0, 50);
            save(next);
            speak('Saved note');
          }
          break;
        }
        case 'notes_read': {
          if (notes.length === 0) {
            speak('No notes yet');
          } else {
            const top = notes.slice(0, 5).join('. ');
            speak(`Your notes: ${top}`);
          }
          break;
        }
        case 'notes_clear': {
          save([]);
          speak('Cleared notes');
          break;
        }
        case 'unknown':
        default:
          speak('Sorry, I did not understand');
          break;
      }
    },
    [contacts, notes, save]
  );

  const toggleMic = useCallback(() => {
    if (listening) {
      stop();
    } else {
      start();
    }
  }, [listening, start, stop]);

  const readableRemaining = useMemo(() => {
    const s = Math.ceil(remaining / 1000);
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }, [remaining]);

  return (
    <div className="container">
      <div className="header">
        <div>
          <div className="title">Phone Voice Assistant</div>
          <div className="subtitle">Web-based commands for calls, texts, maps, search, timers, and notes.</div>
        </div>
        <div className="badge">{supported ? 'Voice ready' : 'Voice not supported'}</div>
      </div>

      <div className="grid" style={{ marginTop: 16 }}>
        <div className="card">
          <div className="row" style={{ gap: 16, alignItems: 'center', justifyContent: 'space-between' }}>
            <button className={`mic ${listening ? 'active' : ''}`} onClick={toggleMic} aria-pressed={listening} aria-label={listening ? 'Stop listening' : 'Start listening'}>
              {listening ? 'Listening?' : 'Tap to Speak'}
            </button>
            <div className="grow">
              <div className="sectionTitle">Heard</div>
              <div className="card" style={{ padding: 12, minHeight: 54 }}>
                <div className="mono">{lastCommand || <span className="small">Say something like ?call 1234567890?</span>}</div>
              </div>
              <div className="row" style={{ marginTop: 12 }}>
                <input className="input grow" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Type a command (e.g., search for coffee near me)" />
                <button className="btn" onClick={() => run(manual)}>Run</button>
              </div>
              <div className="small" style={{ marginTop: 8 }}>Status: {status}</div>
            </div>
          </div>

          <hr className="hr" />

          <div className="sectionTitle">Examples</div>
          <div className="list">
            {[
              'call +15555550100',
              'text +15555550100 meet at 6pm',
              'navigate to times square',
              'open youtube',
              'search for best ramen nearby',
              'set timer 10 minutes',
              'note buy milk',
              'read notes',
              'clear notes',
              'help',
            ].map((x) => (
              <button key={x} className="chip" onClick={() => run(x)}>{x}</button>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="sectionTitle">Assistant</div>
          <div style={{ display: 'grid', gap: 8 }}>
            <div><span className="small">Intent</span><div className="mono">{intent?.type ?? '-'}</div></div>
            <div><span className="small">Description</span><div>{intent?.description ?? '-'}</div></div>
            {intent?.type === 'timer' && timerEndsAt && (
              <div>
                <span className="small">Timer</span>
                <div className="mono">?? {readableRemaining}</div>
              </div>
            )}
            <div>
              <span className="small">Notes</span>
              {notes.length === 0 ? (
                <div className="mono">(none)</div>
              ) : (
                <ul>
                  {notes.map((n, i) => (
                    <li key={i} className="mono">? {n}</li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <span className="small">Limitations</span>
              <div className="small">Web cannot toggle system settings (Wi?Fi, brightness, flashlight) or open native apps like camera. Phone actions use tel:/sms: links and open websites in a new tab.</div>
            </div>
          </div>
        </div>
      </div>

      <div style={{ marginTop: 16 }} className="small">Tip: If voice isn?t supported on your browser, type commands in the box.</div>
    </div>
  );
}
