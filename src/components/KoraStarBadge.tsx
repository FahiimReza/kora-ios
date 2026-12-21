import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Stop, Circle } from 'react-native-svg';

interface KoraStarBadgeProps {
  size?: 'sm' | 'md' | 'lg';
  variant?: 'star' | 'code' | 'goal' | 'voice';
}

export const KoraStarBadge = React.memo(function KoraStarBadge({
  size = 'md',
  variant = 'star',
}: KoraStarBadgeProps) {
  const outer = size === 'sm' ? 28 : size === 'lg' ? 40 : 36;
  const iconSize = size === 'sm' ? 14 : size === 'lg' ? 19 : 17;
  const gradId = `kora-badge-${variant}-${size}`;
  const glowId = `kora-glow-${variant}-${size}`;

  return (
    <View
      style={[
        styles.wrap,
        {
          width: outer,
          height: outer,
          borderRadius: outer / 2,
        },
      ]}
    >
      <Svg
        width={outer}
        height={outer}
        viewBox={`0 0 ${outer} ${outer}`}
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <RadialGradient id={glowId} cx="35%" cy="30%" r="70%">
            <Stop offset="0%" stopColor="rgba(217, 70, 239, 0.42)" />
            <Stop offset="60%" stopColor="rgba(157, 28, 143, 0.14)" />
            <Stop offset="100%" stopColor="rgba(0, 0, 0, 0)" />
          </RadialGradient>
        </Defs>
        <Circle cx={outer / 2} cy={outer / 2} r={outer / 2} fill={`url(#${glowId})`} />
      </Svg>

      <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none">
        <Defs>
          <LinearGradient id={gradId} x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
            <Stop offset="0%" stopColor="#FAF5FF" />
            <Stop offset="48%" stopColor="#E879F9" />
            <Stop offset="100%" stopColor="#9D1C8F" />
          </LinearGradient>
        </Defs>
        {variant === 'code' ? (
          <>
            <Circle cx="12" cy="12" r="8" fill={`url(#${gradId})`} opacity={0.22} />
            <Path
              d="M9 9.2L6.2 12L9 14.8M15 9.2L17.8 12L15 14.8M13.2 8.2L10.8 15.8"
              stroke={`url(#${gradId})`}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : variant === 'goal' ? (
          <Path
            d="M12 2.5L13.9 8.1L19.5 6.5L15.9 11.2L21.5 13.4L15.8 14.9L17.5 20.5L12.7 16.9L10.5 22L9.2 16.2L3.5 17.5L7.3 12.8L2.5 10.2L8.3 9.1L7 3.5L11.3 7.2L12 2.5Z"
            fill={`url(#${gradId})`}
          />
        ) : variant === 'voice' ? (
          <Path
            d="M6 10V14M10 6.5V17.5M14 8.5V15.5M18 10.5V13.5"
            stroke={`url(#${gradId})`}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
        ) : (
          <Path
            d="M12 2.5C12.6 8.1 15.9 11.4 21.5 12C15.9 12.6 12.6 15.9 12 21.5C11.4 15.9 8.1 12.6 2.5 12C8.1 11.4 11.4 8.1 12 2.5Z"
            fill={`url(#${gradId})`}
          />
        )}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: '#121215',
    shadowColor: '#D946EF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    overflow: 'hidden',
  },
});
