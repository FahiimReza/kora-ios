import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import type { AgentVoiceState } from '../engine/types';
import { COLORS } from '../theme/colors';

interface AgentOrbProps {
  voiceState: AgentVoiceState;
  onActivate: () => void;
  size?: number;
}

const VIEW_SIZE = 248;
const CX = VIEW_SIZE / 2;
const CY = VIEW_SIZE / 2;

function buildRibbonPath(
  baseRadius: number,
  amp: number,
  freqA: number,
  freqB: number,
  steps = 80
): string {
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const wave = Math.sin(theta * freqA) * 0.6 + Math.cos(theta * freqB) * 0.4;
    const r = baseRadius + wave * amp;
    const x = (CX + Math.cos(theta) * r).toFixed(1);
    const y = (CY + Math.sin(theta) * r).toFixed(1);
    d += i === 0 ? `M${x},${y}` : `L${x},${y}`;
  }
  return `${d}Z`;
}

function buildFibonacciDots(count: number, radius: number, tilt: number) {
  const dots: { key: number; x: number; y: number; r: number; color: string; opacity: number }[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  for (let i = 0; i < count; i++) {
    const y0 = 1 - (i / (count - 1)) * 2;
    const rad = Math.sqrt(Math.max(0, 1 - y0 * y0));
    const theta = golden * i;
    const x0 = Math.cos(theta) * rad;
    const z0 = Math.sin(theta) * rad;

    const ry = y0 * cosT - z0 * sinT;
    const rz = y0 * sinT + z0 * cosT;
    const rx = x0;

    const wave = Math.sin(rx * 2.8) * Math.cos(ry * 2.5) * 6.5;
    const rr = radius + wave;
    const persp = 2.6 / (2.6 - rz * 0.72);
    const sx = CX + rx * rr * persp;
    const sy = CY + ry * rr * persp;
    const depth = (rz + 1) * 0.5;
    const rim = 1 - Math.abs(rz);

    const color =
      rim > 0.62 ? '#E879F9' : depth > 0.68 ? '#F5D0FE' : depth > 0.35 ? '#D946EF' : '#9D1C8F';
    dots.push({
      key: i,
      x: sx,
      y: sy,
      r: 1.05 + rim * 1.15,
      color,
      opacity: Math.max(0.18, Math.min(0.95, 0.22 + depth * 0.45 + rim * 0.38)),
    });
  }
  return dots;
}

/**
 * 60fps GPU-accelerated violet-magenta fluid particle orb using native-driven
 * Animated transforms on precomputed Fibonacci sphere shells — low CPU/RAM on iPhone 11.
 */
export const AgentOrb = React.memo(function AgentOrb({
  voiceState,
  onActivate,
  size = VIEW_SIZE,
}: AgentOrbProps) {
  const breatheAnim = useRef(new Animated.Value(0)).current;
  const spinSlowAnim = useRef(new Animated.Value(0)).current;
  const spinFastAnim = useRef(new Animated.Value(0)).current;
  const rippleAnim = useRef(new Animated.Value(0)).current;
  const activeGlowAnim = useRef(new Animated.Value(0.35)).current;
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const layers = useMemo(
    () => ({
      outerDots: buildFibonacciDots(180, 82, 0.42),
      innerDots: buildFibonacciDots(96, 63, -0.58),
      outerRibbon: buildRibbonPath(88, 5.2, 3, 5),
      innerRibbon: buildRibbonPath(72, 4.0, 4, 2),
    }),
    []
  );

  useEffect(() => {
    const breatheLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(breatheAnim, {
          toValue: 1,
          duration: 1850,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(breatheAnim, {
          toValue: 0,
          duration: 1850,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const spinSlowLoop = Animated.loop(
      Animated.timing(spinSlowAnim, {
        toValue: 1,
        duration: 16000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const spinFastLoop = Animated.loop(
      Animated.timing(spinFastAnim, {
        toValue: 1,
        duration: 4200,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const rippleLoop = Animated.loop(
      Animated.timing(rippleAnim, {
        toValue: 1,
        duration: 2400,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      })
    );

    breatheLoop.start();
    spinSlowLoop.start();
    spinFastLoop.start();
    rippleLoop.start();

    return () => {
      breatheLoop.stop();
      spinSlowLoop.stop();
      spinFastLoop.stop();
      rippleLoop.stop();
    };
  }, [breatheAnim, rippleAnim, spinFastAnim, spinSlowAnim]);

  useEffect(() => {
    const isSpeaking = voiceState === 'speaking';
    const isThinking = voiceState === 'thinking' || voiceState === 'settling';
    const isListening = voiceState === 'listening';
    const isEnded = voiceState === 'ended';
    const isPaused = voiceState === 'paused' || voiceState === 'idle';

    Animated.parallel([
      Animated.timing(activeGlowAnim, {
        toValue: isSpeaking ? 1 : isThinking ? 0.9 : isListening ? 0.78 : isEnded ? 0.25 : 0.48,
        duration: 280,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: isSpeaking ? 1.07 : isThinking ? 0.95 : isEnded ? 0.87 : isPaused ? 0.96 : 1.01,
        friction: 7,
        tension: 60,
        useNativeDriver: true,
      }),
    ]).start();
  }, [activeGlowAnim, scaleAnim, voiceState]);

  const breatheScale = breatheAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.97, 1.04],
  });
  const spinSlowDeg = spinSlowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const spinReverseDeg = spinSlowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['360deg', '0deg'],
  });
  const spinFastDeg = spinFastAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const rippleScale = rippleAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.76, 1.2],
  });
  const rippleAlpha = rippleAnim.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [0.42, 0.14, 0],
  });

  const isActive =
    voiceState === 'listening' ||
    voiceState === 'speaking' ||
    voiceState === 'thinking' ||
    voiceState === 'settling';
  const showRipple = voiceState === 'listening' || voiceState === 'speaking';

  const overlayLabel =
    voiceState === 'ended'
      ? 'Tap to reset'
      : voiceState === 'paused' || voiceState === 'idle'
        ? 'Tap to talk'
        : null;

  return (
    <Pressable
      onPress={onActivate}
      accessibilityRole="button"
      accessibilityLabel={overlayLabel ?? 'Kora fluid particle orb'}
      style={({ pressed }) => [
        styles.container,
        { width: size, height: size, transform: [{ scale: pressed ? 0.96 : 1 }] },
      ]}
    >
      <Animated.View
        style={[
          styles.layer,
          {
            width: size,
            height: size,
            transform: [{ scale: Animated.multiply(scaleAnim, breatheScale) }],
          },
        ]}
      >
        {/* Volumetric magenta-violet aura */}
        <Animated.View
          pointerEvents="none"
          style={[styles.layer, { opacity: activeGlowAnim }]}
        >
          <Svg width={size} height={size} viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}>
            <Defs>
              <RadialGradient id="koraAura" cx="55%" cy="45%" r="52%">
                <Stop offset="0%" stopColor="rgba(217, 70, 239, 0.42)" />
                <Stop offset="42%" stopColor="rgba(157, 28, 143, 0.30)" />
                <Stop offset="70%" stopColor="rgba(88, 28, 135, 0.10)" />
                <Stop offset="100%" stopColor="rgba(0, 0, 0, 0)" />
              </RadialGradient>
            </Defs>
            <Circle cx={CX} cy={CY} r={116} fill="url(#koraAura)" />
          </Svg>
        </Animated.View>

        {/* Expanding speaking/listening ripple */}
        {showRipple && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.layer,
              { opacity: rippleAlpha, transform: [{ scale: rippleScale }] },
            ]}
          >
            <Svg width={size} height={size} viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}>
              <Circle
                cx={CX}
                cy={CY}
                r={88}
                fill="none"
                stroke={voiceState === 'speaking' ? COLORS.accentLight : COLORS.accent}
                strokeWidth={1.25}
              />
            </Svg>
          </Animated.View>
        )}

        {/* Outer woven Fibonacci particle lattice */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.layer,
            {
              opacity: voiceState === 'ended' ? 0.35 : 0.96,
              transform: [{ rotate: spinSlowDeg }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}>
            <Path
              d={layers.outerRibbon}
              fill="none"
              stroke="rgba(217, 70, 239, 0.24)"
              strokeWidth={1.2}
            />
            {layers.outerDots.map((d) => (
              <Circle
                key={d.key}
                cx={d.x}
                cy={d.y}
                r={d.r}
                fill={d.color}
                opacity={d.opacity}
              />
            ))}
          </Svg>
        </Animated.View>

        {/* Counter-rotating inner pearlescent shell */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.layer,
            {
              opacity: isActive ? 0.95 : 0.65,
              transform: [{ rotate: voiceState === 'thinking' ? spinFastDeg : spinReverseDeg }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}>
            <Path
              d={layers.innerRibbon}
              fill="rgba(157, 28, 143, 0.08)"
              stroke="rgba(245, 208, 254, 0.32)"
              strokeWidth={1.1}
            />
            {layers.innerDots.map((d) => (
              <Circle
                key={d.key}
                cx={d.x}
                cy={d.y}
                r={d.r * 0.92}
                fill={d.color}
                opacity={d.opacity * 0.85}
              />
            ))}
          </Svg>
        </Animated.View>

        {/* Soft luminous core */}
        <View style={styles.coreDot} pointerEvents="none" />
      </Animated.View>

      {overlayLabel && (
        <View style={styles.overlayLabelWrap} pointerEvents="none">
          <Text style={styles.overlayLabel}>{overlayLabel}</Text>
        </View>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
  },
  layer: {
    position: 'absolute',
    inset: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coreDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#FAF5FF',
    shadowColor: '#D946EF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.95,
    shadowRadius: 14,
  },
  overlayLabelWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(13, 13, 15, 0.82)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(217, 70, 239, 0.35)',
  },
  overlayLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.2,
    color: COLORS.textPrimary,
  },
});
