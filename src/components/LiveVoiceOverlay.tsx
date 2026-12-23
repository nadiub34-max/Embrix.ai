import { Mic, MicOff, PhoneOff, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { LiveVoiceController, LiveVoicePhase } from '../hooks/useLiveVoice';
import { computeByteTimeDomainRms, formatCallDuration } from '../lib/liveAudio';
import { PakMindLogo } from './Logo';

interface LiveVoiceOverlayProps {
  controller: LiveVoiceController;
}

const PHASE_COPY: Record<LiveVoicePhase, { label: string; hint: string }> = {
  idle: { label: 'Ready', hint: '' },
  connecting: { label: 'Connecting...', hint: 'Starting real-time voice session' },
  reconnecting: { label: 'Reconnecting...', hint: 'Restoring your voice connection' },
  listening: { label: 'Listening', hint: 'Speak naturally — you can interrupt anytime' },
  thinking: { label: 'Thinking', hint: 'Preparing a voice reply' },
  speaking: { label: 'Speaking', hint: 'Speak anytime to interrupt' },
  error: { label: 'Unavailable', hint: 'Could not keep the live voice session open' },
};

const BAR_COUNT = 36;

export function LiveVoiceOverlay({ controller }: LiveVoiceOverlayProps) {
  const {
    phase,
    isActive,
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
  } = controller;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const orbCoreRef = useRef<HTMLDivElement | null>(null);
  const orbRingRef = useRef<HTMLDivElement | null>(null);
  const orbHaloRef = useRef<HTMLDivElement | null>(null);

  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const micMutedRef = useRef(isMicMuted);
  micMutedRef.current = isMicMuted;
  const speakerMutedRef = useRef(isSpeakerMuted);
  speakerMutedRef.current = isSpeakerMuted;

  // Lock body scroll and support Escape key to end conversation while overlay is open
  useEffect(() => {
    if (!isActive) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        endSession();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isActive, endSession]);

  // 60fps real-time audio waveform & reactive voice orb driven directly by Web Audio analysers
  useEffect(() => {
    if (!isActive) return undefined;

    let rafId = 0;
    let smoothedLevel = 0;
    let timeData = new Uint8Array(256);
    let freqData = new Uint8Array(128);
    const barHeights = new Float32Array(BAR_COUNT);

    const draw = (now: number) => {
      const currentPhase = phaseRef.current;
      const useOutput = currentPhase === 'speaking' && !speakerMutedRef.current;
      const useInput = currentPhase === 'listening' && !micMutedRef.current;

      const analyser = useOutput
        ? getOutputAnalyser()
        : useInput
          ? getInputAnalyser()
          : null;

      let targetLevel = 0;
      if (analyser) {
        if (timeData.length !== analyser.fftSize) {
          timeData = new Uint8Array(analyser.fftSize);
        }
        if (freqData.length !== analyser.frequencyBinCount) {
          freqData = new Uint8Array(analyser.frequencyBinCount);
        }
        analyser.getByteTimeDomainData(timeData);
        analyser.getByteFrequencyData(freqData);
        targetLevel = computeByteTimeDomainRms(timeData);
      }

      // Gentle ambient breathing only for transitional phases (connecting / thinking / reconnecting)
      const breathing =
        currentPhase === 'thinking'
          ? 0.16 + 0.08 * Math.sin(now * 0.0055)
          : currentPhase === 'connecting' || currentPhase === 'reconnecting'
            ? 0.12 + 0.05 * Math.sin(now * 0.0038)
            : 0.03 + 0.015 * Math.sin(now * 0.0024);

      const desiredLevel = analyser ? Math.max(targetLevel, 0.03) : breathing;
      smoothedLevel += (desiredLevel - smoothedLevel) * 0.2;

      // Drive orb scale & glow smoothly without React re-renders
      const orbScale =
        currentPhase === 'speaking'
          ? 1 + smoothedLevel * 0.28
          : currentPhase === 'listening'
            ? 1 + smoothedLevel * 0.2
            : 1 + smoothedLevel * 0.1;

      const ringScale = 1 + smoothedLevel * 0.45;
      const haloOpacity =
        currentPhase === 'error'
          ? 0.18
          : currentPhase === 'speaking'
            ? Math.min(0.95, 0.4 + smoothedLevel * 0.65)
            : Math.min(0.8, 0.25 + smoothedLevel * 0.55);

      if (orbCoreRef.current) {
        orbCoreRef.current.style.transform = `scale(${orbScale.toFixed(3)})`;
      }
      if (orbRingRef.current) {
        orbRingRef.current.style.transform = `scale(${ringScale.toFixed(3)})`;
        orbRingRef.current.style.opacity = Math.min(0.85, 0.2 + smoothedLevel * 0.7).toFixed(3);
      }
      if (orbHaloRef.current) {
        orbHaloRef.current.style.opacity = haloOpacity.toFixed(3);
        orbHaloRef.current.style.transform = `scale(${(1 + smoothedLevel * 0.35).toFixed(3)})`;
      }

      // Draw crisp real-time symmetric audio waveform
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssWidth = canvas.clientWidth || 300;
        const cssHeight = canvas.clientHeight || 56;
        if (canvas.width !== Math.round(cssWidth * dpr) || canvas.height !== Math.round(cssHeight * dpr)) {
          canvas.width = Math.round(cssWidth * dpr);
          canvas.height = Math.round(cssHeight * dpr);
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, cssWidth, cssHeight);

          const gap = cssWidth / BAR_COUNT;
          const barWidth = Math.max(2.5, Math.min(4.5, gap * 0.48));
          const centerY = cssHeight / 2;
          const maxBarHeight = cssHeight * 0.84;

          for (let i = 0; i < BAR_COUNT; i += 1) {
            // Symmetric distance from center so the waveform blooms cleanly from the middle
            const centerDist = Math.abs(i - (BAR_COUNT - 1) / 2) / ((BAR_COUNT - 1) / 2);
            const envelope = Math.pow(1 - centerDist * 0.72, 1.35);

            let rawBar = 0;
            if (analyser && freqData.length > 0) {
              // Map symmetric center bars onto the voice-dominant low/mid frequencies
              const binIdx = Math.min(
                freqData.length - 1,
                Math.floor(centerDist * Math.min(freqData.length * 0.55, 42))
              );
              rawBar = (freqData[binIdx] / 255) * envelope;
            } else if (currentPhase === 'thinking' || currentPhase === 'connecting' || currentPhase === 'reconnecting') {
              const wave = 0.5 + 0.5 * Math.sin(now * 0.006 - centerDist * 4.5);
              rawBar = wave * 0.34 * envelope;
            } else {
              rawBar = 0.06 * envelope;
            }

            const targetHeight = Math.max(4, rawBar * maxBarHeight);
            barHeights[i] += (targetHeight - barHeights[i]) * 0.28;

            const h = barHeights[i];
            const x = i * gap + (gap - barWidth) / 2;
            const y = centerY - h / 2;

            if (currentPhase === 'error') {
              ctx.fillStyle = `rgba(248, 113, 113, ${(0.35 + (h / maxBarHeight) * 0.55).toFixed(2)})`;
            } else if (currentPhase === 'listening' && micMutedRef.current) {
              ctx.fillStyle = 'rgba(130, 155, 146, 0.32)';
            } else if (currentPhase === 'speaking') {
              ctx.fillStyle = `rgba(52, 240, 162, ${(0.4 + (h / maxBarHeight) * 0.6).toFixed(2)})`;
            } else {
              ctx.fillStyle = `rgba(0, 200, 120, ${(0.35 + (h / maxBarHeight) * 0.65).toFixed(2)})`;
            }

            const radius = barWidth / 2;
            ctx.beginPath();
            if (typeof ctx.roundRect === 'function') {
              ctx.roundRect(x, y, barWidth, h, radius);
            } else {
              ctx.rect(x, y, barWidth, h);
            }
            ctx.fill();
          }
        }
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [isActive, getInputAnalyser, getOutputAnalyser]);

  if (!isActive) return null;

  const statusMeta = PHASE_COPY[phase];
  const statusLabel =
    phase === 'reconnecting' && reconnectAttempt > 0
      ? `Reconnecting (${reconnectAttempt}/3)...`
      : phase === 'listening' && isMicMuted
        ? 'Microphone muted'
        : statusMeta.label;

  const activeCaption =
    phase === 'speaking' && assistantTranscript
      ? assistantTranscript
      : userTranscript || assistantTranscript;

  const isOrbSpeaking = phase === 'speaking';
  const isOrbThinking = phase === 'thinking' || phase === 'connecting' || phase === 'reconnecting';
  const isOrbError = phase === 'error';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="PakMind AI Live Voice Conversation"
      className="pakmind-fade-enter fixed inset-0 z-50 flex flex-col justify-between overflow-hidden bg-[#000000] text-[#F2F7F5]"
    >
      {/* Subtle Ambient Emerald Background Glow */}
      <div
        className="pointer-events-none absolute inset-0"
        aria-hidden="true"
        style={{
          background: isOrbError
            ? 'radial-gradient(circle at 50% 44%, rgba(239,68,68,0.14) 0%, transparent 60%)'
            : isOrbSpeaking
              ? 'radial-gradient(circle at 50% 44%, rgba(0,200,120,0.24) 0%, rgba(0,143,87,0.08) 40%, transparent 72%)'
              : 'radial-gradient(circle at 50% 44%, rgba(0,200,120,0.16) 0%, rgba(0,143,87,0.05) 42%, transparent 70%)',
        }}
      />

      {/* Minimal Top Bar */}
      <header className="relative z-10 flex h-16 shrink-0 items-center justify-between px-5 pt-[env(safe-area-inset-top)] sm:px-8">
        <div className="flex items-center gap-2.5">
          <PakMindLogo size={26} />
          <div className="flex flex-col leading-tight">
            <span className="font-display text-sm font-semibold tracking-tight text-[#F2F7F5]">
              PakMind <span className="text-[#00C878]">Live</span>
            </span>
            <span className="text-[11px] text-[#7DA896]">Real-time voice</span>
          </div>
        </div>

        <div className="rounded-full border border-[#00C878]/20 bg-[#071510]/80 px-3 py-1 font-mono text-xs font-medium text-[#B8E6D2] tabular-nums">
          {formatCallDuration(durationSeconds)}
        </div>
      </header>

      {/* Center Animated Voice Orb, Status & Real-Time Waveform */}
      <main className="relative z-10 mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center px-6 text-center">
        {/* Orb Stage */}
        <div className="relative flex h-64 w-64 items-center justify-center sm:h-72 sm:w-72">
          {/* Outer Atmospheric Halo */}
          <div
            ref={orbHaloRef}
            aria-hidden="true"
            className={`pointer-events-none absolute h-56 w-56 rounded-full blur-3xl transition-colors duration-500 sm:h-64 sm:w-64 ${
              isOrbError
                ? 'bg-red-500/35'
                : isOrbSpeaking
                  ? 'bg-[#19E694]/45'
                  : isMicMuted
                    ? 'bg-zinc-500/20'
                    : 'bg-[#00C878]/35'
            }`}
          />

          {/* Expanding Reactive Ring */}
          <div
            ref={orbRingRef}
            aria-hidden="true"
            className={`pointer-events-none absolute h-48 w-48 rounded-full border transition-colors duration-300 sm:h-52 sm:w-52 ${
              isOrbError
                ? 'border-red-400/35'
                : isOrbSpeaking
                  ? 'border-[#3FF5AC]/55'
                  : isMicMuted
                    ? 'border-zinc-500/25'
                    : 'border-[#00C878]/40'
            }`}
          />

          {/* Rotating Luminous Arc While Connecting / Thinking */}
          {isOrbThinking && (
            <div
              aria-hidden="true"
              className="live-orb-spin pointer-events-none absolute h-52 w-52 rounded-full sm:h-56 sm:w-56"
              style={{
                background:
                  'conic-gradient(from 0deg, transparent 0%, rgba(0,200,120,0.08) 45%, rgba(0,200,120,0.85) 82%, transparent 100%)',
                WebkitMask:
                  'radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 1.5px))',
                mask: 'radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 1.5px))',
              }}
            />
          )}

          {/* Core Animated Glowing Orb */}
          <div
            ref={orbCoreRef}
            aria-hidden="true"
            className={`relative h-36 w-36 rounded-full transition-colors duration-500 sm:h-40 sm:w-40 ${
              isOrbError
                ? 'live-orb-core-error'
                : isMicMuted && phase === 'listening'
                  ? 'live-orb-core-muted'
                  : isOrbSpeaking
                    ? 'live-orb-core-speaking'
                    : 'live-orb-core'
            }`}
          >
            {/* Subtle Liquid Inner Highlight */}
            <span className="absolute inset-3 rounded-full bg-gradient-to-br from-white/25 via-transparent to-transparent blur-[6px]" />
            <span className="absolute inset-0 rounded-full ring-1 ring-inset ring-white/15" />
          </div>
        </div>

        {/* Status Label */}
        <div className="mt-2 flex flex-col items-center">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full transition-colors ${
                isOrbError
                  ? 'bg-red-400'
                  : isMicMuted && phase === 'listening'
                    ? 'bg-zinc-400'
                    : isOrbSpeaking
                      ? 'bg-[#3FF5AC] shadow-[0_0_10px_#3FF5AC]'
                      : 'bg-[#00C878] shadow-[0_0_10px_#00C878]'
              }`}
            />
            <span
              aria-live="polite"
              className="font-display text-2xl font-semibold tracking-tight text-[#F2F7F5]"
            >
              {statusLabel}
            </span>
          </div>
          {statusMeta.hint && (
            <p className="mt-1.5 text-xs text-[#88B5A2]">
              {isMicMuted && phase === 'listening'
                ? 'Tap the microphone button to unmute'
                : statusMeta.hint}
            </p>
          )}
        </div>

        {/* Real-Time Web Audio Waveform */}
        <div className="mt-7 w-full max-w-xs sm:max-w-sm">
          <canvas
            ref={canvasRef}
            className="h-14 w-full"
            aria-label="Live audio waveform"
          />
        </div>

        {/* Subtle Live Transcript Caption or Error */}
        <div className="mt-5 flex min-h-[58px] w-full max-w-md flex-col items-center justify-center px-2">
          {error ? (
            <div
              role="alert"
              className="flex flex-col items-center gap-3 rounded-2xl border border-red-500/30 bg-red-950/35 px-4 py-3 text-center text-xs leading-relaxed text-red-200"
            >
              <span>{error}</span>
              {phase === 'error' && (
                <button
                  type="button"
                  onClick={() => void startSession()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#00C878] px-4 text-xs font-semibold text-[#021009] transition-colors hover:bg-[#14DA8A]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Try Again</span>
                </button>
              )}
            </div>
          ) : activeCaption ? (
            <p className="line-clamp-2 text-sm leading-relaxed text-[#C8E7D9]/90">
              {activeCaption}
            </p>
          ) : null}
        </div>
      </main>

      {/* Bottom Voice Controls */}
      <footer className="relative z-10 shrink-0 px-6 pt-3 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-sm items-center justify-center gap-5 sm:gap-7">
          {/* Microphone Mute / Unmute */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={toggleMicMute}
              aria-label={isMicMuted ? 'Unmute microphone' : 'Mute microphone'}
              aria-pressed={isMicMuted}
              title={isMicMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`inline-flex h-14 w-14 items-center justify-center rounded-full border transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C878] active:scale-95 sm:h-16 sm:w-16 ${
                isMicMuted
                  ? 'border-zinc-400/40 bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
                  : 'border-[#00C878]/30 bg-[#0B1C15] text-[#D8F5E8] hover:border-[#00C878]/65 hover:bg-[#112A20]'
              }`}
            >
              {isMicMuted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
            </button>
            <span className="text-[11px] font-medium text-[#8EB5A5]">
              {isMicMuted ? 'Unmute' : 'Mute'}
            </span>
          </div>

          {/* End Conversation */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={endSession}
              aria-label="End Conversation"
              title="End Conversation"
              className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-red-500 text-white shadow-[0_0_28px_-6px_rgba(239,68,68,0.65)] transition-all duration-200 hover:bg-red-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black active:scale-95 sm:h-[72px] sm:w-[72px]"
            >
              <PhoneOff className="h-6 w-6 sm:h-7 sm:w-7" />
            </button>
            <span className="text-[11px] font-medium text-[#F5C5C5]">End</span>
          </div>

          {/* Speaker Mute / Unmute */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={toggleSpeakerMute}
              aria-label={isSpeakerMuted ? 'Unmute speaker' : 'Mute speaker'}
              aria-pressed={isSpeakerMuted}
              title={isSpeakerMuted ? 'Unmute speaker' : 'Mute speaker'}
              className={`inline-flex h-14 w-14 items-center justify-center rounded-full border transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C878] active:scale-95 sm:h-16 sm:w-16 ${
                isSpeakerMuted
                  ? 'border-amber-400/40 bg-amber-950/55 text-amber-200 hover:bg-amber-900/55'
                  : 'border-[#00C878]/30 bg-[#0B1C15] text-[#D8F5E8] hover:border-[#00C878]/65 hover:bg-[#112A20]'
              }`}
            >
              {isSpeakerMuted ? (
                <VolumeX className="h-6 w-6" />
              ) : (
                <Volume2 className="h-6 w-6" />
              )}
            </button>
            <span className="text-[11px] font-medium text-[#8EB5A5]">
              {isSpeakerMuted ? 'Sound Off' : 'Speaker'}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
