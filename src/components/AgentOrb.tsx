import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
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

function buildDeformedSphereDots(
  rings: number,
  segments: number,
  radius: number,
  tiltX: number,
  twist: number
) {
  const dots: { key: string; x: number; y: number; r: number; color: string; opacity: number }[] = [];
  const cosX = Math.cos(tiltX);
  const sinX = Math.sin(tiltX);

  for (let ri = 1; ri < rings; ri++) {
    const v = ri / rings;
    const phi = v * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    const count = Math.max(12, Math.round(segments * (0.3 + 0.7 * sinPhi)));

    for (let si = 0; si < count; si++) {
      const u = si / count;
      const theta = u * Math.PI * 2 + v * twist;

      const x0 = sinPhi * Math.cos(theta);
      const y0 = cosPhi;
      const z0 = sinPhi * Math.sin(theta);

      // Rotate around X axis
      const y1 = y0 * cosX - z0 * sinX;
      const z1 = y0 * sinX + z0 * cosX;
      const x1 = x0;

      // Multi-lobe organic silk displacement matching the 3D fluid mesh ball
      const lobe =
        Math.sin(x1 * 3.1 + y1 * 2.2) * 0.55 +
        Math.cos(z1 * 2.9 - x1 * 2.4) * 0.45;
      const r = radius + lobe * 11.5;

      const persp = 2.85 / (2.85 - z1 * 0.78);
      const sx = CX + x1 * r * persp;
      const sy = CY + y1 * r * persp;

      const depth = (z1 + 1) * 0.5;
      const rim = Math.pow(Math.max(0, 1 - Math.abs(z1)), 1.35);

      const color =
        rim > 0.62
          ? '#E879F9'
          : depth > 0.72
            ? '#F5D0FE'
            : depth > 0.42
              ? '#D946EF'
              : '#9D1C8F';

      dots.push({
        key: `${ri}-${si}`,
        x: sx,
        y: sy,
        r: 0.95 + rim * 1.15 + depth * 0.35,
        color,
        opacity: Math.max(0.14, Math.min(0.96, 0.16 + depth * 0.46 + rim * 0.44)),
      });
    }
  }
  return dots;
}

function buildSilkLatitudeArcs(radius: number, tiltX: number): string[] {
  const paths: string[] = [];
  const cosX = Math.cos(tiltX);
  const sinX = Math.sin(tiltX);
  const latCount = 7;
  const steps = 64;

  for (let li = 1; li <= latCount; li++) {
    const phi = (li / (latCount + 1)) * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    let d = '';
    for (let s = 0; s <= steps; s++) {
      const theta = (s / steps) * Math.PI * 2;
      const x0 = sinPhi * Math.cos(theta);
      const y0 = cosPhi;
      const z0 = sinPhi * Math.sin(theta);

      const y1 = y0 * cosX - z0 * sinX;
      const z1 = y0 * sinX + z0 * cosX;
      const x1 = x0;

      const lobe =
        Math.sin(x1 * 3.0 + y1 * 2.1) * 0.55 +
        Math.cos(z1 * 2.7 - x1 * 2.2) * 0.45;
      const r = radius + lobe * 9.5;
      const persp = 2.85 / (2.85 - z1 * 0.78);
      const sx = (CX + x1 * r * persp).toFixed(1);
      const sy = (CY + y1 * r * persp).toFixed(1);
      d += s === 0 ? `M${sx},${sy}` : `L${sx},${sy}`;
    }
    paths.push(`${d}Z`);
  }
  return paths;
}

/**
 * Dense volumetric 3D morphing violet-magenta mesh ball built with layered
 * Fibonacci/latitude silk shells & native-driven GPU transforms (A13 / 4 GB RAM safe).
 * No centered text pill inside the orb.
 */
export const AgentOrb = React.memo(function AgentOrb({
  voiceState,
  onActivate,
  size = VIEW_SIZE,
}: AgentOrbProps) {
  const breatheAnim = useRef(new Animated.Value(0)).current;
  const spinSlowAnim = useRef(new Animated.Value(0)).current;
  const spinReverseAnim = useRef(new Animated.Value(0)).current;
  const spinFastAnim = useRef(new Animated.Value(0)).current;
  const rippleAnim = useRef(new Animated.Value(0)).current;
  const glowOpacity = useRef(new Animated.Value(0.6)).current;
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const mesh = useMemo(
    () => ({
      outerDots: buildDeformedSphereDots(18, 34, 84, 0.36, 1.3),
      innerDots: buildDeformedSphereDots(12, 24, 64, -0.52, -1.6),
      latArcsA: buildSilkLatitudeArcs(83, 0.42),
      latArcsB: buildSilkLatitudeArcs(68, -0.68),
    }),
    []
  );

  useEffect(() => {
    const breatheLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(breatheAnim, {
          toValue: 1,
          duration: 1900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(breatheAnim, {
          toValue: 0,
          duration: 1900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const spinSlowLoop = Animated.loop(
      Animated.timing(spinSlowAnim, {
        toValue: 1,
        duration: 18000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const spinReverseLoop = Animated.loop(
      Animated.timing(spinReverseAnim, {
        toValue: 1,
        duration: 13000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const spinFastLoop = Animated.loop(
      Animated.timing(spinFastAnim, {
        toValue: 1,
        duration: 4500,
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
    spinReverseLoop.start();
    spinFastLoop.start();
    rippleLoop.start();

    return () => {
      breatheLoop.stop();
      spinSlowLoop.stop();
      spinReverseLoop.stop();
      spinFastLoop.stop();
      rippleLoop.stop();
    };
  }, [breatheAnim, rippleAnim, spinFastAnim, spinReverseAnim, spinSlowAnim]);

  useEffect(() => {
    const isSpeaking = voiceState === 'speaking';
    const isThinking = voiceState === 'thinking' || voiceState === 'settling';
    const isListening = voiceState === 'listening';
    const isEnded = voiceState === 'ended';
    const isIdle = voiceState === 'idle' || voiceState === 'paused';

    Animated.parallel([
      Animated.timing(glowOpacity, {
        toValue: isSpeaking ? 1 : isThinking ? 0.92 : isListening ? 0.85 : isEnded ? 0.28 : 0.6,
        duration: 280,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: isSpeaking ? 1.07 : isThinking ? 0.96 : isEnded ? 0.86 : isIdle ? 0.97 : 1.02,
        friction: 7,
        tension: 60,
        useNativeDriver: true,
      }),
    ]).start();
  }, [glowOpacity, scaleAnim, voiceState]);

  const breatheScale = breatheAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.97, 1.04],
  });
  const spinSlowDeg = spinSlowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const spinReverseDeg = spinReverseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['360deg', '0deg'],
  });
  const spinFastDeg = spinFastAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const rippleScale = rippleAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.8, 1.18],
  });
  const rippleAlpha = rippleAnim.interpolate({
    inputRange: [0, 0.65, 1],
    outputRange: [0.38, 0.14, 0],
  });

  const isThinking = voiceState === 'thinking' || voiceState === 'settling';
  const showRipple = voiceState === 'listening' || voiceState === 'speaking';

  return (
    <Pressable
      onPress={onActivate}
      accessibilityRole="button"
      accessibilityLabel={
        voiceState === 'ended'
          ? 'Resume Kora voice session'
          : voiceState === 'paused' || voiceState === 'idle'
            ? 'Start talking to Kora'
            : 'Kora voice agent orb'
      }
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
            opacity: voiceState === 'ended' ? 0.45 : 1,
            transform: [{ scale: Animated.multiply(scaleAnim, breatheScale) }],
          },
        ]}
      >
        {/* Volumetric inner deep-plum to electric-magenta glow */}
        <Animated.View pointerEvents="none" style={[styles.layer, { opacity: glowOpacity }]}>
          <Svg width={size} height={size} viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}>
            <Defs>
              <RadialGradient id="koraVolumetricAura" cx="55%" cy="44%" r="54%">
                <Stop offset="0%" stopColor="rgba(245, 208, 254, 0.34)" />
                <Stop offset="34%" stopColor="rgba(217, 70, 239, 0.42)" />
                <Stop offset="62%" stopColor="rgba(157, 28, 143, 0.28)" />
                <Stop offset="100%" stopColor="rgba(0, 0, 0, 0)" />
              </RadialGradient>
            </Defs>
            <Circle cx={CX} cy={CY} r={118} fill="url(#koraVolumetricAura)" />
          </Svg>
        </Animated.View>

        {/* Subtle expanding wave ring while listening or speaking */}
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
                r={92}
                fill="none"
                stroke={voiceState === 'speaking' ? COLORS.accentLight : COLORS.accent}
                strokeWidth={1.2}
              />
            </Svg>
          </Animated.View>
        )}

        {/* Outer deformed silk latitude mesh + woven particle shell */}
        <Animated.View
          pointerEvents="none"
          style={[styles.layer, { transform: [{ rotate: spinSlowDeg }] }]}
        >
          <Svg width={size} height={size} viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}>
            {mesh.latArcsA.map((d, idx) => (
              <Path
                key={`la-${idx}`}
                d={d}
                fill="none"
                stroke="rgba(217, 70, 239, 0.24)"
                strokeWidth={0.9}
              />
            ))}
            {mesh.outerDots.map((d) => (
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

        {/* Counter-rotating dense inner pearlescent mesh shell */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.layer,
            { transform: [{ rotate: isThinking ? spinFastDeg : spinReverseDeg }] },
          ]}
        >
          <Svg width={size} height={size} viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}>
            {mesh.latArcsB.map((d, idx) => (
              <Path
                key={`lb-${idx}`}
                d={d}
                fill="none"
                stroke="rgba(245, 208, 254, 0.2)"
                strokeWidth={0.8}
              />
            ))}
            {mesh.innerDots.map((d) => (
              <Circle
                key={d.key}
                cx={d.x}
                cy={d.y}
                r={d.r * 0.9}
                fill={d.color}
                opacity={d.opacity * 0.85}
              />
            ))}
          </Svg>
        </Animated.View>
      </Animated.View>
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
});
