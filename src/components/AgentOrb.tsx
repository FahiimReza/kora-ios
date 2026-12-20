import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import type { AgentVoiceState } from '../engine/types';
import { COLORS } from '../theme/colors';

interface AgentOrbProps {
  voiceState: AgentVoiceState;
  onActivate: () => void;
  size?: number;
}

const ORB_SIZE = 216;
const CX = ORB_SIZE / 2;
const CY = ORB_SIZE / 2;
const WHITE: [number, number, number] = [255, 255, 255];
const EMERALD: [number, number, number] = [16, 185, 129];
const MINT: [number, number, number] = [52, 211, 153];
const DEEP_EMERALD: [number, number, number] = [5, 150, 105];

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixRgba(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number,
  alpha: number
): string {
  const r = Math.round(mix(c1[0], c2[0], t));
  const g = Math.round(mix(c1[1], c2[1], t));
  const b = Math.round(mix(c1[2], c2[2], t));
  const a = Math.max(0, Math.min(1, alpha)).toFixed(3);
  return `rgba(${r},${g},${b},${a})`;
}

function buildWavePath(
  phase: number,
  baseRadius: number,
  amp: number,
  freqA: number,
  freqB: number,
  speedA: number,
  speedB: number,
  steps = 64
): string {
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const wave1 = Math.sin(theta * freqA + phase * speedA);
    const wave2 = Math.cos(theta * freqB - phase * speedB);
    const wave3 = Math.sin(theta * (freqA + freqB) + phase * (speedA * 0.65));
    const displacement = (wave1 * 0.52 + wave2 * 0.33 + wave3 * 0.15) * amp;
    const r = baseRadius + displacement;
    const x = (CX + Math.cos(theta) * r).toFixed(1);
    const y = (CY + Math.sin(theta) * r).toFixed(1);
    d += i === 0 ? `M${x},${y}` : `L${x},${y}`;
  }
  return `${d}Z`;
}

function buildArcPath(radius: number, startAngle: number, endAngle: number): string {
  const x1 = CX + Math.cos(startAngle) * radius;
  const y1 = CY + Math.sin(startAngle) * radius;
  const x2 = CX + Math.cos(endAngle) * radius;
  const y2 = CY + Math.sin(endAngle) * radius;
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
  return `M${x1.toFixed(1)},${y1.toFixed(1)} A${radius.toFixed(1)},${radius.toFixed(1)} 0 ${largeArc} 1 ${x2.toFixed(1)},${y2.toFixed(1)}`;
}

interface OrbFrame {
  phase: number;
  energy: number;
  opacity: number;
  radiusScale: number;
  emeraldBlend: number;
  thinkBlend: number;
}

export function AgentOrb({ voiceState, onActivate, size = ORB_SIZE }: AgentOrbProps) {
  const stateRef = useRef<AgentVoiceState>(voiceState);
  const animRef = useRef<OrbFrame>({
    phase: 0,
    energy: 0.42,
    opacity: 1,
    radiusScale: 1,
    emeraldBlend: voiceState === 'speaking' ? 1 : 0.25,
    thinkBlend: voiceState === 'thinking' ? 1 : 0,
  });

  const [frame, setFrame] = useState<OrbFrame>(animRef.current);

  useEffect(() => {
    stateRef.current = voiceState;
  }, [voiceState]);

  useEffect(() => {
    let rafId = 0;
    let lastTime = Date.now();
    let frameCounter = 0;

    const tick = () => {
      const now = Date.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const mode = stateRef.current;
      let targetEnergy = 0.42;
      let targetOpacity = 1;
      let targetRadiusScale = 1;
      let targetEmerald = 0.25;
      let targetThink = 0;
      let speedMultiplier = 1;

      if (mode === 'speaking') {
        targetEnergy = 1.0;
        targetRadiusScale = 1.05;
        targetEmerald = 1.0;
        speedMultiplier = 1.8;
      } else if (mode === 'listening') {
        targetEnergy = 0.42;
        targetRadiusScale = 1.0;
        targetEmerald = 0.22;
        speedMultiplier = 0.95;
      } else if (mode === 'thinking') {
        targetEnergy = 0.22;
        targetRadiusScale = 0.92;
        targetEmerald = 0.65;
        targetThink = 1.0;
        speedMultiplier = 2.2;
      } else if (mode === 'paused') {
        targetEnergy = 0.1;
        targetOpacity = 0.48;
        targetRadiusScale = 0.91;
        targetEmerald = 0.15;
        speedMultiplier = 0.4;
      } else if (mode === 'ended') {
        targetEnergy = 0.03;
        targetOpacity = 0.26;
        targetRadiusScale = 0.85;
        targetEmerald = 0.08;
        speedMultiplier = 0.2;
      }

      const lerp = 1 - Math.exp(-dt * 6);
      const cur = animRef.current;
      cur.energy += (targetEnergy - cur.energy) * lerp;
      cur.opacity += (targetOpacity - cur.opacity) * lerp;
      cur.radiusScale += (targetRadiusScale - cur.radiusScale) * lerp;
      cur.emeraldBlend += (targetEmerald - cur.emeraldBlend) * lerp;
      cur.thinkBlend += (targetThink - cur.thinkBlend) * lerp;
      cur.phase += dt * 1.45 * speedMultiplier;

      // Throttle React SVG re-renders to ~30fps on iPhone 11 for low CPU & battery use
      frameCounter += 1;
      if (frameCounter % 2 === 0) {
        setFrame({ ...cur });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const { phase, energy, opacity, radiusScale, emeraldBlend, thinkBlend } = frame;
  const breathe = Math.sin(phase * 1.1) * (2.0 + energy * 3.0);
  const baseR = 64 * radiusScale + breathe;

  const pulsePhase = (phase * 0.3) % 1;
  const rippleR = baseR + 10 + pulsePhase * 28;
  const rippleAlpha = (1 - pulsePhase) * (0.24 + emeraldBlend * 0.1) * opacity;

  const ring1 = buildWavePath(phase, baseR + 11, 2.0 + energy * 10.5, 3, 5, 0.9, 1.25);
  const ring2 = buildWavePath(phase, baseR + 2, 2.6 + energy * 12.2, 4, 2, -1.1, 1.5);
  const ring3 = buildWavePath(phase, baseR - 4, 2.0 + energy * 9.2, 3, 6, 1.45, -0.95);
  const ring4 = buildWavePath(phase, baseR - 11, 1.6 + energy * 7.8, 5, 3, -1.6, 1.3);

  const barCount = 32;
  const innerR = baseR * 0.52;
  const thinkStartA = phase * 1.9;

  return (
    <Pressable
      onPress={onActivate}
      accessibilityRole="button"
      accessibilityLabel={
        voiceState === 'ended'
          ? 'Start live voice conversation'
          : voiceState === 'paused'
            ? 'Tap to talk'
            : 'Prompt offline agent check-in'
      }
      style={({ pressed }) => [
        styles.container,
        { width: size, height: size, transform: [{ scale: pressed ? 0.97 : 1 }] },
      ]}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${ORB_SIZE} ${ORB_SIZE}`}>
        <Defs>
          <RadialGradient id="aura" cx="50%" cy="50%" r="50%">
            <Stop
              offset="0%"
              stopColor={mixRgba(
                WHITE,
                EMERALD,
                emeraldBlend,
                (0.14 + emeraldBlend * 0.14) * opacity * (0.7 + energy * 0.45)
              )}
            />
            <Stop
              offset="52%"
              stopColor={mixRgba(
                [161, 161, 170],
                EMERALD,
                emeraldBlend,
                (0.05 + emeraldBlend * 0.07) * opacity
              )}
            />
            <Stop offset="100%" stopColor="rgba(0,0,0,0)" />
          </RadialGradient>

          <RadialGradient id="pinCore" cx="50%" cy="50%" r="50%">
            <Stop
              offset="0%"
              stopColor={`rgba(255,255,255,${(0.88 * opacity).toFixed(3)})`}
            />
            <Stop
              offset="50%"
              stopColor={mixRgba(
                WHITE,
                EMERALD,
                emeraldBlend,
                (0.28 + emeraldBlend * 0.2) * opacity
              )}
            />
            <Stop offset="100%" stopColor="rgba(0,0,0,0)" />
          </RadialGradient>
        </Defs>

        {/* Ambient aura */}
        <Circle cx={CX} cy={CY} r={baseR * 1.6} fill="url(#aura)" />

        {/* Breathing outer ripple */}
        {(voiceState === 'listening' || voiceState === 'speaking') && (
          <Circle
            cx={CX}
            cy={CY}
            r={rippleR}
            fill="none"
            stroke={mixRgba(WHITE, EMERALD, emeraldBlend, rippleAlpha)}
            strokeWidth={1}
          />
        )}

        {/* Layer 1: Outer harmonic ring */}
        <Path
          d={ring1}
          fill="none"
          stroke={mixRgba(DEEP_EMERALD, EMERALD, emeraldBlend, (0.34 + emeraldBlend * 0.32) * opacity)}
          strokeWidth={1.15}
        />

        {/* Layer 2: Primary waveform ring */}
        <Path
          d={ring2}
          fill={mixRgba(WHITE, EMERALD, emeraldBlend, (0.06 + emeraldBlend * 0.08) * opacity)}
          stroke={mixRgba(EMERALD, MINT, emeraldBlend, (0.62 + emeraldBlend * 0.34) * opacity)}
          strokeWidth={1.8 + emeraldBlend * 0.4}
        />

        {/* Layer 3: Secondary harmonic strand */}
        <Path
          d={ring3}
          fill="none"
          stroke={mixRgba(WHITE, MINT, emeraldBlend, (0.42 + emeraldBlend * 0.34) * opacity)}
          strokeWidth={1.3}
        />

        {/* Layer 4: Crisp white inner ring */}
        <Path
          d={ring4}
          fill="none"
          stroke={mixRgba(WHITE, EMERALD, emeraldBlend * 0.28, (0.94 - emeraldBlend * 0.1) * opacity)}
          strokeWidth={1.85 - emeraldBlend * 0.25}
        />

        {/* Orbital inference arcs when local GGUF model is thinking */}
        {thinkBlend > 0.04 && (
          <>
            <Path
              d={buildArcPath(baseR + 17, thinkStartA, thinkStartA + Math.PI * 0.72)}
              fill="none"
              stroke={`rgba(16,185,129,${(0.9 * thinkBlend).toFixed(3)})`}
              strokeWidth={2}
              strokeLinecap="round"
            />
            <Path
              d={buildArcPath(baseR + 17, thinkStartA + Math.PI, thinkStartA + Math.PI * 1.38)}
              fill="none"
              stroke={`rgba(255,255,255,${(0.75 * thinkBlend).toFixed(3)})`}
              strokeWidth={1.6}
              strokeLinecap="round"
            />
          </>
        )}

        {/* 32 radial acoustic equalizer ticks */}
        {Array.from({ length: barCount }).map((_, i) => {
          const angle = (i / barCount) * Math.PI * 2 + phase * 0.15;
          const harmonic =
            0.5 +
            0.5 *
              Math.sin(i * 0.72 + phase * 3.1) *
              Math.cos(i * 0.35 - phase * 1.9);
          const len = 2.4 + harmonic * (2.8 + energy * 11.8);
          const x1 = CX + Math.cos(angle) * (innerR - len * 0.35);
          const y1 = CY + Math.sin(angle) * (innerR - len * 0.35);
          const x2 = CX + Math.cos(angle) * (innerR + len * 0.65);
          const y2 = CY + Math.sin(angle) * (innerR + len * 0.65);
          const isPrimary = i % 2 === 0;
          return (
            <Line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={
                isPrimary
                  ? mixRgba(WHITE, EMERALD, emeraldBlend * 0.85, 0.84 * opacity)
                  : mixRgba(EMERALD, WHITE, 1 - emeraldBlend * 0.7, 0.72 * opacity)
              }
              strokeWidth={1.5}
              strokeLinecap="round"
            />
          );
        })}

        {/* Center luminous pin-core */}
        <Circle cx={CX} cy={CY} r={14} fill="url(#pinCore)" />
      </Svg>

      {(voiceState === 'ended' || voiceState === 'paused') && (
        <View style={styles.overlayLabelWrap} pointerEvents="none">
          <Text style={styles.overlayLabel}>
            {voiceState === 'ended' ? 'Tap to resume' : 'Tap to talk'}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
  },
  overlayLabelWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
    color: COLORS.textSecondary,
  },
});
