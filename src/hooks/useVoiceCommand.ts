import { useCallback, useEffect, useRef, useState } from 'react';

export type VoiceMode = 'idle' | 'standby' | 'listening';
export type VoiceSpeed = 'slow' | 'normal' | 'fast';

export const VOICE_SPEED_RATES: Record<VoiceSpeed, number> = {
  slow: 0.8,
  normal: 1.0,
  fast: 1.25,
};

export interface VoiceErrorState {
  code: 'unsupported' | 'denied' | 'no-device' | 'network' | 'no-speech' | 'unknown';
  message: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

const WAKE_PHRASE_REGEX = /\b(?:hey\s+)?hello\b[,:;.!?]?\s*/i;

export function extractAfterWakePhrase(text: string): { detected: boolean; command: string } {
  const match = text.match(WAKE_PHRASE_REGEX);
  if (!match || match.index === undefined) {
    return { detected: false, command: '' };
  }
  const after = text.slice(match.index + match[0].length).trim();
  return { detected: true, command: after };
}

export function cleanTextForSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' code snippet omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>-]+/g, ' ')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface UseVoiceCommandOptions {
  onCommand: (spokenText: string) => void;
  language?: string;
  voiceSpeed?: VoiceSpeed;
}

export function useVoiceCommand({
  onCommand,
  language = 'en-US',
  voiceSpeed = 'normal',
}: UseVoiceCommandOptions) {
  const [supported] = useState(() => Boolean(getSpeechRecognitionCtor()));
  const [ttsSupported] = useState(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window
  );
  const [mode, setMode] = useState<VoiceMode>('idle');
  const [wakeWordEnabled, setWakeWordEnabled] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [wakeTriggered, setWakeTriggered] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [permissionState, setPermissionState] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [error, setError] = useState<VoiceErrorState | null>(null);

  const onCommandRef = useRef(onCommand);
  onCommandRef.current = onCommand;

  const voiceSpeedRef = useRef<VoiceSpeed>(voiceSpeed);
  voiceSpeedRef.current = voiceSpeed;

  const modeRef = useRef<VoiceMode>('idle');
  modeRef.current = mode;

  const wakeEnabledRef = useRef(false);
  wakeEnabledRef.current = wakeWordEnabled;

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const shouldRunRef = useRef(false);
  const isRestartingRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const activeTranscriptRef = useRef('');
  const sentForSessionRef = useRef(false);
  const lastErrorCodeRef = useRef<string | null>(null);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore synthesis cancel errors
      }
    }
    setIsSpeaking(false);
  }, []);

  const speak = useCallback(
    (rawText: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const cleaned = cleanTextForSpeech(rawText);
      if (!cleaned) return;
      stopSpeaking();
      try {
        const utterance = new SpeechSynthesisUtterance(cleaned);
        utterance.rate = VOICE_SPEED_RATES[voiceSpeedRef.current] ?? 1.0;
        utterance.pitch = 1.0;
        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => setIsSpeaking(false);
        utterance.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utterance);
      } catch {
        setIsSpeaking(false);
      }
    },
    [stopSpeaking]
  );

  const clearTimers = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const stopRecognitionInstance = useCallback(() => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onstart = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // ignore abort error
      }
    }
  }, []);

  const dispatchCommand = useCallback(
    (rawText: string) => {
      const cleaned = rawText.trim();
      if (!cleaned || sentForSessionRef.current) return;
      sentForSessionRef.current = true;
      activeTranscriptRef.current = '';
      setTranscript('');
      setWakeTriggered(false);
      if (silenceTimerRef.current !== null) {
        window.clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }

      onCommandRef.current(cleaned);

      if (wakeEnabledRef.current && shouldRunRef.current) {
        setMode('standby');
        window.setTimeout(() => {
          sentForSessionRef.current = false;
        }, 600);
      } else {
        shouldRunRef.current = false;
        stopRecognitionInstance();
        setMode('idle');
      }
    },
    [stopRecognitionInstance]
  );

  const requestMicPermission = useCallback(async (): Promise<boolean> => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return true;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      for (const track of stream.getTracks()) {
        track.stop();
      }
      setPermissionState('granted');
      return true;
    } catch (err) {
      const errName = (err as { name?: string })?.name || '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setPermissionState('denied');
        setError({
          code: 'denied',
          message:
            'Microphone access is blocked. Allow microphone permission in your browser settings to use voice commands.',
        });
        return false;
      }
      if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setError({
          code: 'no-device',
          message: 'No microphone was detected on this device.',
        });
        return false;
      }
      return true;
    }
  }, []);

  const scheduleSilenceSubmit = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
    }
    silenceTimerRef.current = window.setTimeout(() => {
      if (modeRef.current === 'listening' && activeTranscriptRef.current.trim()) {
        dispatchCommand(activeTranscriptRef.current);
      }
    }, 1700);
  }, [dispatchCommand]);

  const startRecognitionLoop = useCallback(
    (initialMode: VoiceMode) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setError({
          code: 'unsupported',
          message:
            'Voice recognition is not supported in this browser. Try Chrome on Android or desktop.',
        });
        setMode('idle');
        shouldRunRef.current = false;
        return;
      }

      stopSpeaking();
      stopRecognitionInstance();
      lastErrorCodeRef.current = null;
      sentForSessionRef.current = false;
      activeTranscriptRef.current = '';
      setTranscript('');
      setError(null);
      setMode(initialMode);
      shouldRunRef.current = true;

      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = language;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setPermissionState('granted');
        isRestartingRef.current = false;
      };

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        if (!shouldRunRef.current) return;

        let combinedFinal = '';
        let combinedInterim = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result?.[0]?.transcript || '';
          if (result.isFinal) {
            combinedFinal += text + ' ';
          } else {
            combinedInterim += text;
          }
        }

        const chunk = (combinedFinal + combinedInterim).trim();
        if (!chunk) return;

        if (modeRef.current === 'standby') {
          const { detected, command } = extractAfterWakePhrase(chunk);
          if (detected) {
            sentForSessionRef.current = false;
            setWakeTriggered(true);
            setMode('listening');
            if (command) {
              activeTranscriptRef.current = command;
              setTranscript(command);
              if (combinedFinal.trim()) {
                dispatchCommand(command);
              } else {
                scheduleSilenceSubmit();
              }
            } else {
              activeTranscriptRef.current = '';
              setTranscript('');
            }
          }
          return;
        }

        // Active listening mode (direct tap or after "Hello" wake phrase)
        let fullFinal = '';
        let fullInterim = '';
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          const txt = res?.[0]?.transcript || '';
          if (res.isFinal) {
            fullFinal += txt + ' ';
          } else {
            fullInterim += txt;
          }
        }

        const combined = (fullFinal + fullInterim).trim();
        const wakeCheck = extractAfterWakePhrase(combined);
        const cleanedText = wakeCheck.detected && wakeCheck.command ? wakeCheck.command : combined;

        if (cleanedText && !(wakeCheck.detected && !wakeCheck.command)) {
          activeTranscriptRef.current = cleanedText;
          setTranscript(cleanedText);
          scheduleSilenceSubmit();
        }
      };

      rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
        const code = event.error || 'unknown';
        lastErrorCodeRef.current = code;

        if (code === 'aborted') return;

        if (code === 'no-speech') {
          if (modeRef.current === 'listening' && activeTranscriptRef.current.trim()) {
            dispatchCommand(activeTranscriptRef.current);
          }
          return;
        }

        if (code === 'not-allowed' || code === 'service-not-allowed') {
          shouldRunRef.current = false;
          setWakeWordEnabled(false);
          setPermissionState('denied');
          setMode('idle');
          setError({
            code: 'denied',
            message:
              'Microphone permission was denied. Enable it in browser site settings to use voice.',
          });
          return;
        }

        if (code === 'audio-capture') {
          shouldRunRef.current = false;
          setWakeWordEnabled(false);
          setMode('idle');
          setError({
            code: 'no-device',
            message: 'Could not access your microphone. Close other apps using it and try again.',
          });
          return;
        }

        if (code === 'network') {
          setError({
            code: 'network',
            message: 'Speech recognition needs a stable network connection.',
          });
          return;
        }

        setError({
          code: 'unknown',
          message: 'Voice recognition interrupted. Tap to try again.',
        });
      };

      rec.onend = () => {
        if (!shouldRunRef.current) {
          setMode('idle');
          setWakeTriggered(false);
          return;
        }

        const fatalError =
          lastErrorCodeRef.current === 'not-allowed' ||
          lastErrorCodeRef.current === 'service-not-allowed' ||
          lastErrorCodeRef.current === 'audio-capture';
        if (fatalError) {
          shouldRunRef.current = false;
          setMode('idle');
          return;
        }

        if (modeRef.current === 'listening' && activeTranscriptRef.current.trim()) {
          dispatchCommand(activeTranscriptRef.current);
          if (!wakeEnabledRef.current) return;
        }

        if (!isRestartingRef.current && shouldRunRef.current) {
          isRestartingRef.current = true;
          const delayMs = lastErrorCodeRef.current === 'network' ? 1500 : 280;
          restartTimerRef.current = window.setTimeout(() => {
            if (!shouldRunRef.current) {
              isRestartingRef.current = false;
              return;
            }
            isRestartingRef.current = false;
            startRecognitionLoop(wakeEnabledRef.current ? 'standby' : 'listening');
          }, delayMs);
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch {
        setError({
          code: 'unknown',
          message: 'Could not start microphone listening. Please tap again.',
        });
        shouldRunRef.current = false;
        setMode('idle');
      }
    },
    [dispatchCommand, language, scheduleSilenceSubmit, stopRecognitionInstance, stopSpeaking]
  );

  const stopListening = useCallback(() => {
    shouldRunRef.current = false;
    setWakeWordEnabled(false);
    setWakeTriggered(false);
    clearTimers();
    stopRecognitionInstance();
    activeTranscriptRef.current = '';
    setTranscript('');
    setMode('idle');
  }, [clearTimers, stopRecognitionInstance]);

  const startDirectListening = useCallback(async () => {
    setError(null);
    stopSpeaking();
    if (!supported) {
      setError({
        code: 'unsupported',
        message: 'Voice input is not supported in this browser. Try Chrome on Android or desktop.',
      });
      return;
    }
    const allowed = await requestMicPermission();
    if (!allowed) return;
    setWakeTriggered(false);
    startRecognitionLoop('listening');
  }, [requestMicPermission, startRecognitionLoop, stopSpeaking, supported]);

  const toggleWakeWord = useCallback(async () => {
    if (wakeWordEnabled || mode === 'standby') {
      stopListening();
      return;
    }
    setError(null);
    stopSpeaking();
    if (!supported) {
      setError({
        code: 'unsupported',
        message:
          'Hands-free "Hello" wake word is not supported in this browser. Try Chrome on Android.',
      });
      return;
    }
    const allowed = await requestMicPermission();
    if (!allowed) return;
    setWakeWordEnabled(true);
    setWakeTriggered(false);
    startRecognitionLoop('standby');
  }, [
    mode,
    requestMicPermission,
    startRecognitionLoop,
    stopListening,
    stopSpeaking,
    supported,
    wakeWordEnabled,
  ]);

  const submitCurrentTranscript = useCallback(() => {
    const current = activeTranscriptRef.current.trim();
    if (!current) {
      stopListening();
      return;
    }
    dispatchCommand(current);
  }, [dispatchCommand, stopListening]);

  const dismissError = useCallback(() => setError(null), []);

  useEffect(() => {
    return () => {
      shouldRunRef.current = false;
      clearTimers();
      stopRecognitionInstance();
      stopSpeaking();
    };
  }, [clearTimers, stopRecognitionInstance, stopSpeaking]);

  return {
    supported,
    ttsSupported,
    mode,
    wakeWordEnabled,
    wakeTriggered,
    transcript,
    isSpeaking,
    permissionState,
    error,
    startDirectListening,
    toggleWakeWord,
    stopListening,
    submitCurrentTranscript,
    speak,
    stopSpeaking,
    dismissError,
  };
}
