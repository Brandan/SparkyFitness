import React, { useEffect } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { useAnimatedHeaderHeight } from '@react-navigation/native-stack';

interface BelowNativeHeaderProps {
  /** Called with the header's height whenever it changes (large titles shrink). */
  onHeaderHeight: (height: number) => void;
  children?: React.ReactNode;
}

/** The header's height, or null outside a native stack (where the hook throws). */
const useHeaderHeightIfAny = (): ReturnType<
  typeof useAnimatedHeaderHeight
> | null => {
  try {
    return useAnimatedHeaderHeight();
  } catch {
    return null;
  }
};

/**
 * Pins its children just under a native stack header, following the header
 * as an iOS large title collapses. Outside a native stack it pins them to
 * the top.
 */
const BelowNativeHeader: React.FC<BelowNativeHeaderProps> = ({
  onHeaderHeight,
  children,
}) => {
  const headerHeight = useHeaderHeightIfAny();
  useEffect(() => {
    if (!headerHeight) return;
    const id = headerHeight.addListener(({ value }) => onHeaderHeight(value));
    return () => headerHeight.removeListener(id);
  }, [headerHeight, onHeaderHeight]);

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.overlay, { top: headerHeight ?? 0 }]}
    >
      {children}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: { position: 'absolute', left: 0, right: 0 },
});

export default BelowNativeHeader;
