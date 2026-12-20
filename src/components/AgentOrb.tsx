import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Defs, Line, Path, RadialGradient, Stop } from 'react-native-svg';
import type { AgentVoiceState } from '../engine/types';
import { COLORS } from '../theme/colors';

interface AgentOrbProps {
  voiceState: AgentVoiceState;
  onActivate: () => void;
  size?: number;
}

const VIEW_SIZE = 216;
const CX = VIEW_SIZE / 2;
const CY = VIEW_SIZE / 2;

function buildOrganicRingPath(
  baseRadius: number,
  amp: number,
  freqA: number,
  freqB: number,
  steps = 72
): string {
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const wave = Math.sin(theta * freqA) * 0.55 + Math.cos(theta * freqB) * 0.45;
    const r = baseRadius + wave * amp;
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
  return `M${x1.toFixed(1)},${y1.toFixed(1)} A${radius.toFixed(1)},${radius.toFixed(1)} 0 0 1 ${x2.toFixed(1)},${y2.toFixed(1)}`;
}

/**
 * 60fps GPU-accelerated orb using native-driven Animated transforms on static
 * vector layers — silky smooth with negligible CPU usage on iPhone 11.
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
  const emeraldOpacity = useRef(new Animated.Value(0)).current;
  const thinkOpacity = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const paths = useMemo(
    () => ({
      outerRing: buildOrganicRingPath(75, 4.5, 3, 5),
      midRing: buildOrganicRingPath(66, 5.2, 4, 2),
      innerRing: buildOrganicRingPath(56, 3.2, 5, 3),
      arcA: buildArcPath(82, 0, Math.PI * 0.65),
      arcB: buildArcPath(82, Math.PI, Math.PI * 1.4),
      ticks: Array.from({ length: 32 }).map((_, i) => {
        const angle = (i / 32) * Math.PI * 2;
        const innerR = 34;
        const outerR = i % 2 === 0 ? 44 : 40;
        return {
          key: i,
          x1: CX + Math.cos(angle) * innerR,
          y1: CY + Math.sin(angle) * innerR,
          x2: CX + Math.cos(angle) * outerR,
          y2: CY + Math.sin(angle) * outerR,
          primary: i % 2 === 0,
        };
      }),
    }),
    []
  );

  // Continuous GPU-driven loops
  useEffect(() => {
    const breatheLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(breatheAnim, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(breatheAnim, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const spinSlowLoop = Animated.loop(
      Animated.timing(spinSlowAnim, {
        toValue: 1,
        duration: 14000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const spinFastLoop = Animated.loop(
      Animated.timing(spinFastAnim, {
        toValue: 1,
        duration: 1800,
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

  // State-driven smooth crossfades
  useEffect(() => {
    const isSpeaking = voiceState === 'speaking';
    const isThinking = voiceState === 'thinking';
    const isIdleOrPaused = voiceState === 'idle' || voiceState === 'paused';
    const isEnded = voiceState === 'ended';

    Animated.parallel([
      Animated.timing(emeraldOpacity, {
        toValue: isSpeaking ? 1 : isThinking ? 0.55 : isEnded ? 0.08 : 0.25,
        duration: 260,
        useNativeDriver: true,
      }),
      Animated.timing(thinkOpacity, {
        toValue: isThinking ? 1 : 0,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: isSpeaking ? 1.07 : isThinking ? 0.94 : isEnded ? 0.86 : isIdleOrPaused ? 0.95 : 1.0,
        friction: 7,
        tension: 60,
        useNativeDriver: true,
      }),
    ]).start();
  }, [emeraldOpacity, scaleAnim, thinkOpacity, voiceState]);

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
    outputRange: [0.76, 1.18],
  });

  const rippleAlpha = rippleAnim.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [0.35, 0.12, 0],
  });

  const baseOpacity =
    voiceState === 'ended' ? 0.3 : voiceState === 'paused' || voiceState === 'idle' ? 0.62 : 1;

  const overlayLabel =
    voiceState === 'ended'
      ? 'Tap to reset'
      : voiceState === 'paused' || voiceState === 'idle'
        ? 'Tap to talk'
        : null;

  const showRipple = voiceState === 'listening' || voiceState === 'speaking';

  return (
    <Pressable
      onPress={onActivate}
      accessibilityRole="button"
      accessibilityLabel={overlayLabel ?? 'Offline voice agent orb'}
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
            opacity: baseOpacity,
            transform: [{ scale: Animated.multiply(scaleAnim, breatheScale) }],
          },
        ]}
      >
        {/* Expanding listening/speaking ripple */}
        {showRipple && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.layer,
              {
                opacity: rippleAlpha,
                transform: [{ scale: rippleScale }],
              },
            ]}
          >
            <Svg width={size} height={size} viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}>
              <Circle
                cx={CX}
                cy={CY}
                r={78}
                fill="none"
                stroke={voiceState === 'speaking' ? COLORS.emerald : COLORS.textPrimary}
                strokeWidth={1.1}
              />
            </Svg>
          </Animated.View>
        )}

        {/* Base neutral ambient aura + crisp inner ticks */}
        <Animated.View
          pointerEvents="none"
          style={[styles.layer, { transform: [{ rotate: spinSlowDeg }] }]}
        >
          <Svg width={size} height={size} viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}>
            <Defs>
              <RadialGradient id="auraWhite" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor="rgba(255,255,255,0.14)" />
                <Stop offset="55%" stopColor="rgba(161,161,170,0.05)" />
                <Stop offset="100%" stopColor="rgba(0,0,0,0)" />
              </RadialGradient>
            </Defs>
            <Circle cx={CX} cy={CY} r={96} fill="url(#auraWhite)" />
            <Path
              d={paths.innerRing}
              fill="none"
              stroke="rgba(255,255,255,0.9)"
              strokeWidth={1.7}
            />
            {paths.ticks.map((t) => (
              <Line
                key={t.key}
                x1={t.x1}
                y1={t.y1}
                x2={t.x2}
                y2={t.y2}
                stroke={t.primary ? 'rgba(255,255,255,0.75)' : 'rgba(16,185,129,0.75)'}
                strokeWidth={1.5}
                strokeLinecap="round"
              />
            ))}
          </Svg>
        </Animated.View>

        {/* Emerald speaking harmonic rings (crossfades smoothly on GPU) */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.layer,
            { opacity: emeraldOpacity, transform: [{ rotate: spinReverseDeg }] },
          ]}
        >
          <Svg width={size} height={size} viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}>
            <Defs>
              <RadialGradient id="auraEmerald" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor="rgba(16,185,129,0.28)" />
                <Stop offset="58%" stopColor="rgba(16,185,129,0.08)" />
                <Stop offset="100%" stopColor="rgba(0,0,0,0)" />
              </RadialGradient>
            </Defs>
            <Circle cx={CX} cy={CY} r={98} fill="url(#auraEmerald)" />
            <Path
              d={paths.outerRing}
              fill="none"
              stroke={COLORS.emeraldDark}
              strokeOpacity={0.6}
              strokeWidth={1.25}
            />
            <Path
              d={paths.midRing}
              fill="rgba(16,185,129,0.08)"
              stroke={COLORS.emeraldLight}
              strokeWidth={2}
            />
          </Svg>
        </Animated.View>

        {/* Thinking orbital inference arcs */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.layer,
            { opacity: thinkOpacity, transform: [{ rotate: spinFastDeg }] },
          ]}
        >
          <Svg width={size} height={size} viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}>
            <Path
              d={paths.arcA}
              fill="none"
              stroke={COLORS.emerald}
              strokeWidth={2.2}
              strokeLinecap="round"
            />
            <Path
              d={paths.arcB}
              fill="none"
              stroke={COLORS.textPrimary}
              strokeWidth={1.6}
              strokeLinecap="round"
            />
          </Svg>
        </Animated.View>

        {/* Center luminous pin-core */}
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
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.textPrimary,
    shadowColor: COLORS.emerald,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 10,
  },
  overlayLabelWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  overlayLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.2,
    color: COLORS.textPrimary,
  },
});
