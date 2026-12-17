import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LanguageToggle } from '@/components/app/LanguageToggle';
import { Button, Text } from '@/components/ui';
import type { IconName } from '@/constants/categories';
import type { TranslationKey } from '@/locales/types';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';

interface Slide {
  key: string;
  icon: IconName;
  accents: [IconName, IconName];
  title: TranslationKey;
  body: TranslationKey;
}

const SLIDES: Slide[] = [
  { key: '1', icon: 'people', accents: ['home', 'heart'], title: 'onboarding.slide1Title', body: 'onboarding.slide1Body' },
  { key: '2', icon: 'pie-chart', accents: ['receipt', 'checkmark-circle'], title: 'onboarding.slide2Title', body: 'onboarding.slide2Body' },
  { key: '3', icon: 'calendar', accents: ['flash', 'notifications'], title: 'onboarding.slide3Title', body: 'onboarding.slide3Body' },
];

export default function Welcome() {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  // Each slide is given the list's measured height: on web a horizontal list does not
  // stretch its items, so the illustration sat at the top of an empty hero.
  const [listHeight, setListHeight] = useState(0);
  const listRef = useRef<FlatList<Slide>>(null);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== index) setIndex(i);
  };

  const isLast = index === SLIDES.length - 1;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.hero, { backgroundColor: colors.hero, paddingTop: insets.top + spacing.md }]}>
        <View style={styles.topBar}>
          <View style={styles.brand}>
            <Image source={require('@/assets/images/logo-mark.png')} style={styles.logo} contentFit="contain" accessibilityIgnoresInvertColors />
            <Text variant="heading" tone="hero">
              {t('common.appName')}
            </Text>
          </View>
          <LanguageToggle onHero />
        </View>
        <FlatList
          ref={listRef}
          data={SLIDES}
          horizontal
          style={styles.list}
          onLayout={(e) => setListHeight(e.nativeEvent.layout.height)}
          pagingEnabled
          bounces={false}
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={16}
          keyExtractor={(s) => s.key}
          renderItem={({ item }) => (
            <View style={[styles.slide, { width, height: listHeight || undefined }]}>
              <View style={styles.illustration}>
                <View style={[styles.bubble, styles.bubbleA]}>
                  <Ionicons name={item.accents[0]} size={22} color="#FFFFFF" />
                </View>
                <View style={styles.circle}>
                  <Ionicons name={item.icon} size={64} color={colors.hero} />
                </View>
                <View style={[styles.bubble, styles.bubbleB]}>
                  <Ionicons name={item.accents[1]} size={22} color="#FFFFFF" />
                </View>
              </View>
            </View>
          )}
        />
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing.lg }]}>
        <View style={styles.dots} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: SLIDES.length, now: index + 1 }}>
          {SLIDES.map((s, i) => (
            <View key={s.key} style={[styles.dot, { backgroundColor: i === index ? colors.primary : colors.border, width: i === index ? 22 : 8 }]} />
          ))}
        </View>
        <Text variant="title" align="center">
          {t(SLIDES[index].title)}
        </Text>
        <Text tone="muted" align="center" style={styles.body}>
          {t(SLIDES[index].body)}
        </Text>
        <View style={styles.actions}>
          <Button
            title={isLast ? t('onboarding.getStarted') : t('common.next')}
            size="lg"
            fullWidth
            onPress={() => {
              if (isLast) router.push('/sign-up');
              else listRef.current?.scrollToIndex({ index: index + 1, animated: true });
            }}
          />
          <Button title={t('onboarding.haveAccount')} variant="ghost" fullWidth onPress={() => router.push('/sign-in')} />
        </View>
        <Text variant="caption" tone="subtle" align="center">
          {t('common.tagline')}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  hero: { flex: 1.1, borderBottomLeftRadius: radius.xxl + 8, borderBottomRightRadius: radius.xxl + 8, overflow: 'hidden' },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.xl },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  logo: { width: 34, height: 34 },
  list: { flex: 1 },
  slide: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  illustration: { width: 240, height: 220, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 150, height: 150, borderRadius: 75, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  bubble: {
    position: 'absolute',
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubbleA: { top: 10, left: 14 },
  bubbleB: { bottom: 14, right: 10 },
  bottom: { paddingHorizontal: spacing.xl, paddingTop: spacing.xl, gap: spacing.md },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginBottom: spacing.sm },
  dot: { height: 8, borderRadius: 4 },
  body: { minHeight: 44 },
  actions: { gap: spacing.xs, marginTop: spacing.sm },
});
