import { useCallback, useEffect, useRef, useState } from 'react';
import {
  OUTPUT_SAMPLE_RATE,
  TARGET_INPUT_SAMPLE_RATE,
  buildLiveWebSocketUrl,
  computeNormalizedRms,
  downsampleTo16kHz,
  float32ToPcm16Base64,
  pcm16Base64ToFloat32,
} from '../lib/liveAudio';

export type LiveVoicePhase =
  | 'idle'
  | 'connecting'
  | 'reconnecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'error';

const MAX_RECONNECT_ATTEMPTS = 3;
const PING_INTERVAL_MS = 20_000;
const CHUNK_SIZE_SAMPLES = 640; // ~40ms at 16 kHz for ultra-low voice latency

const WORKLET_CODE = `
class PakMindPcmProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      const copy = new Float32Array(input[0].length);
      copy.set(input[0]);
      this.port.postMessage(copy, [copy.buffer]);
    }
    return true;
  }
}
registerProcessor('pakmind-pcm-processor', PakMindPcmProcessor);
`;

interface ServerEvent {
  type?: string;
  data?: string;
  text?: string;
  code?: string;
  message?: string;
  fatal?: boolean;
  interactionStatus?: string;
}

export interface LiveVoiceController {
  phase: LiveVoicePhase;
  isActive: boolean;
  isMicMuted: boolean;
  isSpeakerMuted: boolean;
  error: string | null;
  userTranscript: string;
  assistantTranscript: string;
  durationSeconds: number;
  reconnectAttempt: number;
  startSession: () => Promise<void>;
  endSession: () => void;
  toggleMicMute: () => void;
  toggleSpeakerMute: () => void;
  getInputAnalyser: () => AnalyserNode | null;
  getOutputAnalyser: () => AnalyserNode | null;
}

export function useLiveVoice(): LiveVoiceController {
  const [phase, setPhase] = useState<LiveVoicePhase>('idle');
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [userTranscript, setUserTranscript] = useState('');
  const [assistantTranscript, setAssistantTranscript] = useState('');
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);

  const phaseRef = useRef<LiveVoicePhase>('idle');
  const isMicMutedRef = useRef(false);
  const isSpeakerMutedRef = useRef(false);
  const manualStopRef = useRef(true);
  const fatalErrorRef = useRef(false);
  const isReadyRef = useRef(false);
  const turnCompleteRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const connectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const durationTimerRef = useRef<number | null>(null);
  const thinkingFallbackTimerRef = useRef<number | null>(null);
  const transcriptTimerRef = useRef<number | null>(null);
  const sessionGenRef = useRef(0);
  const userSpokeRecentlyRef = useRef(false);

  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputGainRef = useRef<GainNode | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const workletUrlRef = useRef<string | null>(null);
  const scriptNodeRef = useRef<ScriptProcessorNode | null>(null);
  const muteSinkRef = useRef<GainNode | null>(null);
  const inputSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);

  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef(0);
  const pcmPendingRef = useRef<Float32Array>(new Float32Array(0));

  const setPhaseSafe = useCallback((next: LiveVoicePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (connectTimerRef.current !== null) {
      window.clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
    if (pingTimerRef.current !== null) {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
    if (thinkingFallbackTimerRef.current !== null) {
      window.clearTimeout(thinkingFallbackTimerRef.current);
      thinkingFallbackTimerRef.current = null;
    }
    if (transcriptTimerRef.current !== null) {
      window.clearTimeout(transcriptTimerRef.current);
      transcriptTimerRef.current = null;
    }
  }, []);

  const clearDurationTimer = useCallback(() => {
    if (durationTimerRef.current !== null) {
      window.clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
  }, []);

  const stopAllPlayback = useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.onended = null;
        source.stop(0);
        source.disconnect();
      } catch {
        // source already stopped
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const closeSocket = useCallback((sendEndFrame: boolean) => {
    const socket = wsRef.current;
    wsRef.current = null;
    isReadyRef.current = false;
    if (!socket) return;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    try {
      if (sendEndFrame && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'end' }));
      }
    } catch {
      // ignore
    }
    try {
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close(1000, 'Ended');
      }
    } catch {
      // ignore
    }
  }, []);

  const teardownAudio = useCallback(() => {
    stopAllPlayback();

    try {
      workletNodeRef.current?.port.close();
      workletNodeRef.current?.disconnect();
    } catch {
      // ignore
    }
    workletNodeRef.current = null;

    if (workletUrlRef.current) {
      URL.revokeObjectURL(workletUrlRef.current);
      workletUrlRef.current = null;
    }

    if (scriptNodeRef.current) {
      scriptNodeRef.current.onaudioprocess = null;
      try {
        scriptNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      scriptNodeRef.current = null;
    }

    try {
      inputSourceRef.current?.disconnect();
      muteSinkRef.current?.disconnect();
      inputAnalyserRef.current?.disconnect();
      outputGainRef.current?.disconnect();
      outputAnalyserRef.current?.disconnect();
    } catch {
      // ignore
    }
    inputSourceRef.current = null;
    muteSinkRef.current = null;
    inputAnalyserRef.current = null;
    outputGainRef.current = null;
    outputAnalyserRef.current = null;

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      mediaStreamRef.current = null;
    }

    if (inputCtxRef.current) {
      const ctx = inputCtxRef.current;
      inputCtxRef.current = null;
      void ctx.close().catch(() => undefined);
    }

    if (outputCtxRef.current) {
      const ctx = outputCtxRef.current;
      outputCtxRef.current = null;
      void ctx.close().catch(() => undefined);
    }

    pcmPendingRef.current = new Float32Array(0);
  }, [stopAllPlayback]);

  const scheduleOutputAudio = useCallback(
    (base64Pcm: string) => {
      const ctx = outputCtxRef.current;
      const gain = outputGainRef.current;
      if (!ctx || !gain) return;

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }

      let samples: Float32Array;
      try {
        samples = pcm16Base64ToFloat32(base64Pcm);
      } catch {
        return;
      }
      if (samples.length === 0) return;

      const audioBuffer = ctx.createBuffer(1, samples.length, OUTPUT_SAMPLE_RATE);
      audioBuffer.getChannelData(0).set(samples);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(gain);

      const now = ctx.currentTime;
      const isFirstChunk = activeSourcesRef.current.size === 0;
      if (nextStartTimeRef.current < now + 0.008) {
        // Start first chunk almost immediately (15ms) while keeping tight gapless buffering
        nextStartTimeRef.current = now + (isFirstChunk ? 0.015 : 0.025);
      }
      const startTime = nextStartTimeRef.current;
      nextStartTimeRef.current = startTime + audioBuffer.duration;

      activeSourcesRef.current.add(source);
      if (phaseRef.current !== 'speaking') {
        turnCompleteRef.current = false;
        setPhaseSafe('speaking');
      }

      source.onended = () => {
        activeSourcesRef.current.delete(source);
        try {
          source.disconnect();
        } catch {
          // ignore
        }
        if (
          activeSourcesRef.current.size === 0 &&
          turnCompleteRef.current &&
          !manualStopRef.current &&
          isReadyRef.current
        ) {
          userSpokeRecentlyRef.current = false;
          setPhaseSafe('listening');
        }
      };

      try {
        source.start(startTime);
      } catch {
        activeSourcesRef.current.delete(source);
      }
    },
    [setPhaseSafe]
  );

  const flushAudioChunk = useCallback((rawSamples: Float32Array, sourceRate: number) => {
    if (isMicMutedRef.current || manualStopRef.current) {
      pcmPendingRef.current = new Float32Array(0);
      return;
    }
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN || !isReadyRef.current) {
      return;
    }

    const resampled = downsampleTo16kHz(rawSamples, sourceRate);
    if (resampled.length === 0) return;

    // Detect brief speech activity while listening so UI smoothly shows Thinking after user finishes
    const rms = computeNormalizedRms(resampled);
    if (rms > 0.09) {
      userSpokeRecentlyRef.current = true;
      if (thinkingFallbackTimerRef.current !== null) {
        window.clearTimeout(thinkingFallbackTimerRef.current);
        thinkingFallbackTimerRef.current = null;
      }
    } else if (
      userSpokeRecentlyRef.current &&
      phaseRef.current === 'listening' &&
      thinkingFallbackTimerRef.current === null
    ) {
      thinkingFallbackTimerRef.current = window.setTimeout(() => {
        thinkingFallbackTimerRef.current = null;
        if (
          !manualStopRef.current &&
          phaseRef.current === 'listening' &&
          activeSourcesRef.current.size === 0
        ) {
          userSpokeRecentlyRef.current = false;
          setPhaseSafe('thinking');
        }
      }, 420);
    }

    const prev = pcmPendingRef.current;
    const combined = new Float32Array(prev.length + resampled.length);
    combined.set(prev, 0);
    combined.set(resampled, prev.length);

    let offset = 0;
    while (offset + CHUNK_SIZE_SAMPLES <= combined.length) {
      const slice = combined.subarray(offset, offset + CHUNK_SIZE_SAMPLES);
      const base64 = float32ToPcm16Base64(slice);
      try {
        socket.send(JSON.stringify({ type: 'audio', data: base64 }));
      } catch {
        break;
      }
      offset += CHUNK_SIZE_SAMPLES;
    }

    const remainder = combined.length - offset;
    if (remainder > 0) {
      const tail = new Float32Array(remainder);
      tail.set(combined.subarray(offset));
      pcmPendingRef.current = tail;
    } else {
      pcmPendingRef.current = new Float32Array(0);
    }
  }, [setPhaseSafe]);

  const setupAudioPipeline = useCallback(async (existingStream: MediaStream, gen: number) => {
    const isStale = () => manualStopRef.current || sessionGenRef.current !== gen;
    if (isStale()) {
      for (const track of existingStream.getTracks()) track.stop();
      return;
    }

    mediaStreamRef.current = existingStream;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Audio streaming is not supported in this browser.');
    }

    // Create dedicated 16 kHz input context and 24 kHz output context
    let inputCtx: AudioContext;
    try {
      inputCtx = new AudioCtx({ sampleRate: TARGET_INPUT_SAMPLE_RATE });
    } catch {
      inputCtx = new AudioCtx();
    }
    let outputCtx: AudioContext;
    try {
      outputCtx = new AudioCtx({ sampleRate: OUTPUT_SAMPLE_RATE });
    } catch {
      outputCtx = new AudioCtx();
    }

    inputCtxRef.current = inputCtx;
    outputCtxRef.current = outputCtx;

    await Promise.all([
      inputCtx.state === 'suspended' ? inputCtx.resume().catch(() => undefined) : Promise.resolve(),
      outputCtx.state === 'suspended' ? outputCtx.resume().catch(() => undefined) : Promise.resolve(),
    ]);

    if (isStale()) {
      teardownAudio();
      return;
    }

    const outputAnalyser = outputCtx.createAnalyser();
    outputAnalyser.fftSize = 256;
    outputAnalyser.smoothingTimeConstant = 0.78;
    const outputGain = outputCtx.createGain();
    outputGain.gain.value = isSpeakerMutedRef.current ? 0 : 1;
    outputGain.connect(outputAnalyser);
    outputAnalyser.connect(outputCtx.destination);
    outputAnalyserRef.current = outputAnalyser;
    outputGainRef.current = outputGain;
    nextStartTimeRef.current = outputCtx.currentTime;

    const source = inputCtx.createMediaStreamSource(existingStream);
    inputSourceRef.current = source;

    const inputAnalyser = inputCtx.createAnalyser();
    inputAnalyser.fftSize = 256;
    inputAnalyser.smoothingTimeConstant = 0.78;
    source.connect(inputAnalyser);
    inputAnalyserRef.current = inputAnalyser;

    // Silent gain sink prevents feeding raw microphone back into speakers
    const muteSink = inputCtx.createGain();
    muteSink.gain.value = 0;
    muteSink.connect(inputCtx.destination);
    muteSinkRef.current = muteSink;

    let workletReady = false;
    if (typeof AudioWorkletNode !== 'undefined' && inputCtx.audioWorklet) {
      let localUrl: string | null = null;
      try {
        const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
        localUrl = URL.createObjectURL(blob);
        workletUrlRef.current = localUrl;
        await inputCtx.audioWorklet.addModule(localUrl);
        if (isStale()) {
          if (localUrl && workletUrlRef.current === localUrl) {
            URL.revokeObjectURL(localUrl);
            workletUrlRef.current = null;
          }
          teardownAudio();
          return;
        }
        const node = new AudioWorkletNode(inputCtx, 'pakmind-pcm-processor');
        node.port.onmessage = (event: MessageEvent<Float32Array>) => {
          if (isStale()) return;
          if (event.data instanceof Float32Array) {
            flushAudioChunk(event.data, inputCtx.sampleRate);
          }
        };
        source.connect(node);
        node.connect(muteSink);
        workletNodeRef.current = node;
        workletReady = true;
      } catch {
        if (localUrl && workletUrlRef.current === localUrl) {
          URL.revokeObjectURL(localUrl);
          workletUrlRef.current = null;
        }
        workletReady = false;
      }
    }

    if (isStale()) {
      teardownAudio();
      return;
    }

    if (!workletReady) {
      const processor = inputCtx.createScriptProcessor(2048, 1, 1);
      processor.onaudioprocess = (event: AudioProcessingEvent) => {
        if (isStale()) return;
        flushAudioChunk(event.inputBuffer.getChannelData(0), inputCtx.sampleRate);
      };
      source.connect(processor);
      processor.connect(muteSink);
      scriptNodeRef.current = processor;
    }
  }, [flushAudioChunk, teardownAudio]);

  const openWebSocketRef = useRef<((isReconnect: boolean) => void) | null>(null);

  const openWebSocket = useCallback(
    (isReconnect: boolean) => {
      if (manualStopRef.current || fatalErrorRef.current) return;

      closeSocket(false);
      setPhaseSafe(isReconnect ? 'reconnecting' : 'connecting');

      const wsUrl = buildLiveWebSocketUrl('Zephyr');
      let socket: WebSocket;
      try {
        socket = new WebSocket(wsUrl);
      } catch {
        setError('Could not open a live voice connection.');
        setPhaseSafe('error');
        return;
      }

      wsRef.current = socket;

      if (connectTimerRef.current !== null) {
        window.clearTimeout(connectTimerRef.current);
      }
      connectTimerRef.current = window.setTimeout(() => {
        connectTimerRef.current = null;
        if (wsRef.current === socket && !isReadyRef.current && !manualStopRef.current) {
          try {
            socket.close(4000, 'Connect timeout');
          } catch {
            // ignore
          }
        }
      }, 15_000);

      socket.onopen = () => {
        if (wsRef.current !== socket) return;
        if (pingTimerRef.current !== null) {
          window.clearInterval(pingTimerRef.current);
        }
        pingTimerRef.current = window.setInterval(() => {
          if (wsRef.current === socket && socket.readyState === WebSocket.OPEN) {
            try {
              socket.send(JSON.stringify({ type: 'ping' }));
            } catch {
              // ignore
            }
          }
        }, PING_INTERVAL_MS);
      };

      socket.onmessage = (event) => {
        if (wsRef.current !== socket || manualStopRef.current) return;
        let msg: ServerEvent;
        try {
          msg = JSON.parse(String(event.data)) as ServerEvent;
        } catch {
          return;
        }

        switch (msg.type) {
          case 'ready':
            if (connectTimerRef.current !== null) {
              window.clearTimeout(connectTimerRef.current);
              connectTimerRef.current = null;
            }
            isReadyRef.current = true;
            reconnectAttemptsRef.current = 0;
            setReconnectAttempt(0);
            setError(null);
            turnCompleteRef.current = false;
            setPhaseSafe('listening');
            break;

          case 'audio':
            if (thinkingFallbackTimerRef.current !== null) {
              window.clearTimeout(thinkingFallbackTimerRef.current);
              thinkingFallbackTimerRef.current = null;
            }
            if (msg.data) {
              scheduleOutputAudio(msg.data);
            }
            break;

          case 'inputTranscript':
            if (msg.text) {
              setUserTranscript((prev) => {
                const next = prev ? `${prev} ${msg.text}`.trim() : msg.text!.trim();
                return next.slice(-260);
              });
            }
            break;

          case 'outputTranscript':
            if (msg.text) {
              setAssistantTranscript((prev) => {
                const next = prev ? `${prev}${msg.text}` : msg.text!;
                return next.slice(-340);
              });
            }
            break;

          case 'interrupted':
            stopAllPlayback();
            turnCompleteRef.current = false;
            userSpokeRecentlyRef.current = false;
            setAssistantTranscript('');
            setPhaseSafe('listening');
            break;

          case 'status':
            if (msg.interactionStatus === 'IN_PROGRESS' && activeSourcesRef.current.size === 0) {
              setPhaseSafe('thinking');
            } else if (
              msg.interactionStatus === 'IDLE' &&
              activeSourcesRef.current.size === 0 &&
              isReadyRef.current
            ) {
              setPhaseSafe('listening');
            }
            break;

          case 'turnComplete':
            turnCompleteRef.current = true;
            if (activeSourcesRef.current.size === 0 && isReadyRef.current) {
              userSpokeRecentlyRef.current = false;
              setPhaseSafe('listening');
            }
            // Prepare clean transcripts for next conversational turn on the next user utterance
            if (transcriptTimerRef.current !== null) {
              window.clearTimeout(transcriptTimerRef.current);
            }
            transcriptTimerRef.current = window.setTimeout(() => {
              transcriptTimerRef.current = null;
              if (
                !manualStopRef.current &&
                activeSourcesRef.current.size === 0 &&
                turnCompleteRef.current
              ) {
                setUserTranscript('');
              }
            }, 2200);
            break;

          case 'error':
            if (msg.fatal) {
              fatalErrorRef.current = true;
              clearTimers();
              setError(msg.message || 'Live Voice encountered an error.');
              setPhaseSafe('error');
              closeSocket(false);
            } else if (msg.message) {
              setError(msg.message);
            }
            break;

          default:
            break;
        }
      };

      socket.onerror = () => {
        // Handled cleanly in onclose with reconnection backoff
      };

      socket.onclose = () => {
        if (wsRef.current !== socket) return;
        isReadyRef.current = false;
        if (connectTimerRef.current !== null) {
          window.clearTimeout(connectTimerRef.current);
          connectTimerRef.current = null;
        }
        if (pingTimerRef.current !== null) {
          window.clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        if (manualStopRef.current || fatalErrorRef.current) {
          return;
        }

        if (reconnectAttemptsRef.current < MAX_RECONNECT_ATTEMPTS) {
          const nextAttempt = reconnectAttemptsRef.current + 1;
          reconnectAttemptsRef.current = nextAttempt;
          setReconnectAttempt(nextAttempt);
          setPhaseSafe('reconnecting');
          const delayMs = Math.min(4000, 1000 * Math.pow(2, nextAttempt - 1));
          reconnectTimerRef.current = window.setTimeout(() => {
            reconnectTimerRef.current = null;
            openWebSocketRef.current?.(true);
          }, delayMs);
        } else {
          setError(
            'Lost connection to the Live Voice service after 3 attempts. Tap Try Again to reconnect.'
          );
          setPhaseSafe('error');
        }
      };
    },
    [clearTimers, closeSocket, scheduleOutputAudio, setPhaseSafe, stopAllPlayback]
  );

  useEffect(() => {
    openWebSocketRef.current = openWebSocket;
  }, [openWebSocket]);

  const endSession = useCallback(() => {
    sessionGenRef.current += 1;
    manualStopRef.current = true;
    fatalErrorRef.current = false;
    reconnectAttemptsRef.current = 0;
    clearTimers();
    clearDurationTimer();
    closeSocket(true);
    teardownAudio();
    setReconnectAttempt(0);
    setDurationSeconds(0);
    setUserTranscript('');
    setAssistantTranscript('');
    setError(null);
    setIsMicMuted(false);
    isMicMutedRef.current = false;
    setPhaseSafe('idle');
  }, [clearDurationTimer, clearTimers, closeSocket, setPhaseSafe, teardownAudio]);

  const startSession = useCallback(async () => {
    const gen = sessionGenRef.current + 1;
    sessionGenRef.current = gen;
    manualStopRef.current = false;
    fatalErrorRef.current = false;
    reconnectAttemptsRef.current = 0;
    setReconnectAttempt(0);
    setError(null);
    setUserTranscript('');
    setAssistantTranscript('');
    setDurationSeconds(0);
    setIsMicMuted(false);
    isMicMutedRef.current = false;
    setPhaseSafe('connecting');

    clearTimers();
    clearDurationTimer();
    closeSocket(false);
    teardownAudio();

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Microphone access is not available in this browser.');
      fatalErrorRef.current = true;
      setPhaseSafe('error');
      return;
    }

    // 1. Request mic permission first
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
    } catch (err) {
      if (sessionGenRef.current !== gen || manualStopRef.current) return;
      const domName = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
      if (domName === 'NotAllowedError' || domName === 'PermissionDeniedError') {
        setError(
          'Microphone permission was denied. Allow microphone access in your browser settings and try again.'
        );
      } else if (domName === 'NotFoundError' || domName === 'DevicesNotFoundError') {
        setError('No microphone was found on this device. Connect a microphone and try again.');
      } else {
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Could not start microphone capture.'
        );
      }
      fatalErrorRef.current = true;
      setPhaseSafe('error');
      return;
    }

    if (manualStopRef.current || sessionGenRef.current !== gen) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }

    durationTimerRef.current = window.setInterval(() => {
      setDurationSeconds((s) => s + 1);
    }, 1000);

    // 2. Open Gemini Live WebSocket in parallel with AudioContext/AudioWorklet setup to cut startup latency
    openWebSocket(false);

    try {
      await setupAudioPipeline(stream, gen);
    } catch (err) {
      if (sessionGenRef.current !== gen || manualStopRef.current) {
        teardownAudio();
        return;
      }
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not initialize audio streaming.'
      );
      fatalErrorRef.current = true;
      clearTimers();
      clearDurationTimer();
      closeSocket(true);
      setPhaseSafe('error');
      teardownAudio();
      return;
    }

    if (manualStopRef.current || sessionGenRef.current !== gen) {
      closeSocket(true);
      teardownAudio();
    }
  }, [clearDurationTimer, clearTimers, closeSocket, openWebSocket, setPhaseSafe, setupAudioPipeline, teardownAudio]);

  const toggleMicMute = useCallback(() => {
    setIsMicMuted((prev) => {
      const next = !prev;
      isMicMutedRef.current = next;
      if (mediaStreamRef.current) {
        for (const track of mediaStreamRef.current.getTracks()) {
          track.enabled = !next;
        }
      }
      return next;
    });
  }, []);

  const toggleSpeakerMute = useCallback(() => {
    setIsSpeakerMuted((prev) => {
      const next = !prev;
      isSpeakerMutedRef.current = next;
      if (outputGainRef.current && outputCtxRef.current) {
        outputGainRef.current.gain.setTargetAtTime(
          next ? 0 : 1,
          outputCtxRef.current.currentTime,
          0.02
        );
      }
      return next;
    });
  }, []);

  const getInputAnalyser = useCallback(() => inputAnalyserRef.current, []);
  const getOutputAnalyser = useCallback(() => outputAnalyserRef.current, []);

  // Ensure complete cleanup when unmounted
  useEffect(() => {
    return () => {
      sessionGenRef.current += 1;
      manualStopRef.current = true;
      clearTimers();
      clearDurationTimer();
      closeSocket(true);
      teardownAudio();
    };
  }, [clearDurationTimer, clearTimers, closeSocket, teardownAudio]);

  return {
    phase,
    isActive: phase !== 'idle',
    isMicMuted,
    isSpeakerMuted,
    error,
    userTranscript,
    assistantTranscript,
    durationSeconds,
    reconnectAttempt,
    startSession,
    endSession,
    toggleMicMute,
    toggleSpeakerMute,
    getInputAnalyser,
    getOutputAnalyser,
  };
}
