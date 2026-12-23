import { useCallback, useEffect, useRef, useState } from 'react';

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

export function mergeDictationText(baseText: string, recognized: string): string {
  const base = baseText.trimEnd();
  const spoken = recognized.trim();
  if (!base) return spoken;
  if (!spoken) return base;
  return `${base} ${spoken}`;
}

interface UseVoiceCommandOptions {
  /** Called live as speech is converted to text so it fills the message input for editing. */
  onTranscriptChange: (mergedText: string) => void;
  /** Returns current text inside the message input when recording starts. */
  getCurrentInput: () => string;
  language?: string;
  voiceSpeed?: VoiceSpeed;
}

export function useVoiceCommand({
  onTranscriptChange,
  getCurrentInput,
  language = 'en-US',
  voiceSpeed = 'normal',
}: UseVoiceCommandOptions) {
  const [supported] = useState(() => Boolean(getSpeechRecognitionCtor()));
  const [ttsSupported] = useState(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window
  );
  const [isRecording, setIsRecording] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [permissionState, setPermissionState] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [error, setError] = useState<VoiceErrorState | null>(null);

  const onTranscriptChangeRef = useRef(onTranscriptChange);
  onTranscriptChangeRef.current = onTranscriptChange;
  const getCurrentInputRef = useRef(getCurrentInput);
  getCurrentInputRef.current = getCurrentInput;
  const voiceSpeedRef = useRef<VoiceSpeed>(voiceSpeed);
  voiceSpeedRef.current = voiceSpeed;

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const activeRecordingRef = useRef(false);
  const baseInputRef = useRef('');
  const finalizedRef = useRef('');
  const lastErrorCodeRef = useRef<string | null>(null);
  const startingRef = useRef(false);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore cancel errors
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

  const destroyRecognition = useCallback((abort = true) => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (!rec) return;
    rec.onstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      if (abort) {
        rec.abort();
      } else {
        rec.stop();
      }
    } catch {
      // ignore stop/abort error
    }
  }, []);

  const stopRecording = useCallback(() => {
    activeRecordingRef.current = false;
    setIsRecording(false);
    setInterimText('');
    const rec = recognitionRef.current;
    if (rec) {
      // Stop gracefully so final buffered words still trigger onresult if available
      rec.onerror = null;
      rec.onend = () => {
        recognitionRef.current = null;
      };
      try {
        rec.stop();
      } catch {
        destroyRecognition(true);
      }
    }
  }, [destroyRecognition]);

  const requestMicPermission = useCallback(async (): Promise<boolean> => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      // Fall back to letting SpeechRecognition trigger the browser prompt directly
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
            'Microphone access was denied. Allow microphone permission in your browser settings to dictate messages.',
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

  const startRecording = useCallback(async () => {
    if (startingRef.current || activeRecordingRef.current) return;
    setError(null);
    stopSpeaking();

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError({
        code: 'unsupported',
        message:
          'Voice-to-text is not supported in this browser. Try Chrome, Edge, or Safari to use the microphone.',
      });
      return;
    }

    startingRef.current = true;
    try {
      const allowed = await requestMicPermission();
      if (!allowed) return;

      destroyRecognition(true);
      lastErrorCodeRef.current = null;
      baseInputRef.current = getCurrentInputRef.current() || '';
      finalizedRef.current = '';
      setInterimText('');

      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = language;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setPermissionState('granted');
        activeRecordingRef.current = true;
        setIsRecording(true);
      };

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        let sessionFinal = '';
        let sessionInterim = '';

        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          const txt = res?.[0]?.transcript || '';
          if (res.isFinal) {
            sessionFinal += `${txt} `;
          } else {
            sessionInterim += txt;
          }
        }

        finalizedRef.current = sessionFinal.trim();
        const combinedRecognized = `${finalizedRef.current}${
          finalizedRef.current && sessionInterim.trim() ? ' ' : ''
        }${sessionInterim.trim()}`.trim();

        setInterimText(sessionInterim.trim());

        if (combinedRecognized) {
          onTranscriptChangeRef.current(
            mergeDictationText(baseInputRef.current, combinedRecognized)
          );
        }
      };

      rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
        const code = event.error || 'unknown';
        lastErrorCodeRef.current = code;

        if (code === 'aborted') return;

        if (code === 'no-speech') {
          setError({
            code: 'no-speech',
            message: 'No speech detected. Tap the microphone and speak clearly.',
          });
          return;
        }

        if (code === 'not-allowed' || code === 'service-not-allowed') {
          activeRecordingRef.current = false;
          setIsRecording(false);
          setInterimText('');
          setPermissionState('denied');
          setError({
            code: 'denied',
            message:
              'Microphone permission is blocked. Enable microphone access in your browser site settings.',
          });
          return;
        }

        if (code === 'audio-capture') {
          activeRecordingRef.current = false;
          setIsRecording(false);
          setInterimText('');
          setError({
            code: 'no-device',
            message: 'Could not access your microphone. Close other apps using it and try again.',
          });
          return;
        }

        if (code === 'network') {
          activeRecordingRef.current = false;
          setIsRecording(false);
          setInterimText('');
          setError({
            code: 'network',
            message: 'Voice recognition needs an active internet connection. Please try again.',
          });
          return;
        }

        activeRecordingRef.current = false;
        setIsRecording(false);
        setInterimText('');
        setError({
          code: 'unknown',
          message: 'Voice recording stopped unexpectedly. Tap the microphone to try again.',
        });
      };

      rec.onend = () => {
        recognitionRef.current = null;
        activeRecordingRef.current = false;
        setIsRecording(false);
        setInterimText('');
      };

      recognitionRef.current = rec;
      activeRecordingRef.current = true;
      setIsRecording(true);
      rec.start();
    } catch {
      destroyRecognition(true);
      activeRecordingRef.current = false;
      setIsRecording(false);
      setInterimText('');
      setError({
        code: 'unknown',
        message: 'Could not start voice recording. Please tap the microphone again.',
      });
    } finally {
      startingRef.current = false;
    }
  }, [destroyRecognition, language, requestMicPermission, stopSpeaking]);

  const toggleRecording = useCallback(() => {
    if (activeRecordingRef.current) {
      stopRecording();
    } else {
      void startRecording();
    }
  }, [startRecording, stopRecording]);

  const dismissError = useCallback(() => setError(null), []);

  useEffect(() => {
    return () => {
      activeRecordingRef.current = false;
      destroyRecognition(true);
      stopSpeaking();
    };
  }, [destroyRecognition, stopSpeaking]);

  return {
    supported,
    ttsSupported,
    isRecording,
    interimText,
    isSpeaking,
    permissionState,
    error,
    startRecording,
    stopRecording,
    toggleRecording,
    speak,
    stopSpeaking,
    dismissError,
  };
}
