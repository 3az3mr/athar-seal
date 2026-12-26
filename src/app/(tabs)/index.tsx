import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { CloudOff, Navigation, Settings, WifiOff } from 'lucide-react-native';
import type { TraceCategory } from '../../types/trace.ts';
import { useTracesRadar } from '../../hooks/useTracesRadar.ts';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.ts';
import { tokens } from '../../theme/tokens.ts';
import { StateView } from '../../components/ui/StateView.tsx';
import { CATEGORY_LABELS, TraceCard } from '../../components/features/TraceCard.tsx';
import { RadarMapView } from '../../components/features/RadarMapView.tsx';
import { SettingsModal } from '../../components/features/SettingsModal.tsx';
import { offsetGeoPoint } from '../../utils/geo.ts';
import { DEFAULT_ORIGIN } from '../../services/traceRepository.ts';

type FilterOption = 'all' | TraceCategory;

const FILTERS: Array<{ id: FilterOption; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'warning', label: CATEGORY_LABELS.warning },
  { id: 'secret', label: CATEGORY_LABELS.secret },
  { id: 'witness', label: CATEGORY_LABELS.witness },
  { id: 'moment', label: CATEGORY_LABELS.moment },
];

export default function RadarScreen() {
  const [searchText, setSearchText] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterOption>('all');
  const [isOfflineSimulated, setIsOfflineSimulated] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const debouncedQuery = useDebouncedValue(searchText, 250);

  const { state, userLocation, reload } = useTracesRadar({ isOfflineSimulated });

  const filteredItems = useMemo(() => {
    if (state.kind !== 'ready') return [];
    const q = debouncedQuery.trim().toLowerCase();
    return state.items.filter(({ trace }) => {
      const catOk = activeFilter === 'all' || trace.category === activeFilter;
      const textOk =
        !q ||
        trace.title.toLowerCase().includes(q) ||
        trace.placeLabel.toLowerCase().includes(q) ||
        trace.proof.sealId.toLowerCase().includes(q);
      return catOk && textOk;
    });
  }, [state, activeFilter, debouncedQuery]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  };

  const openTrace = (id: string) => {
    router.push({
      pathname: '/trace/[id]',
      params: {
        id,
        userLat: String(userLocation.lat),
        userLng: String(userLocation.lng),
      },
    });
  };

  const handleSimulateWalk = () => {
    void reload(offsetGeoPoint(DEFAULT_ORIGIN, 38, 18));
  };

  const clearFilters = () => {
    setSearchText('');
    setActiveFilter('all');
  };

  const pendingOutboxCount = state.kind === 'ready' ? state.pendingOutboxCount : 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.brand}>أثَر مختوم</Text>
            <Text style={styles.subtitle}>
              آثار حيّة موثّقة بالبصمة — لا تُفتح إلا عند وقوفك في نطاقها
            </Text>
          </View>
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="تبديل وضع عدم الاتصال"
              onPress={() => setIsOfflineSimulated((v) => !v)}
              style={styles.iconAction}
            >
              <WifiOff
                size={18}
                color={isOfflineSimulated ? tokens.colors.warning : tokens.colors.textSecondary}
              />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="إعدادات الخادم والمزامنة"
              onPress={() => setSettingsOpen(true)}
              style={styles.iconAction}
            >
              <Settings size={18} color={tokens.colors.textSecondary} />
            </Pressable>
          </View>
        </View>

        {state.kind === 'ready' && (state.isOffline || state.pendingOutboxCount > 0) ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setSettingsOpen(true)}
            style={styles.offlineBanner}
          >
            <CloudOff size={16} color={tokens.colors.warning} />
            <Text style={styles.offlineText}>
              {state.isOffline
                ? 'وضع عدم الاتصال — يتم عرض النسخة المحفوظة محليًا'
                : 'متصل بالخادم'}
              {state.pendingOutboxCount > 0
                ? ` • ${state.pendingOutboxCount} بانتظار المزامنة (اضغط للمزامنة)`
                : ''}
            </Text>
          </Pressable>
        ) : null}

        <TextInput
          value={searchText}
          onChangeText={setSearchText}
          placeholder="ابحث بالمكان أو العنوان أو رقم الختم..."
          placeholderTextColor={tokens.colors.textMuted}
          style={styles.searchInput}
          accessibilityLabel="بحث في الآثار القريبة"
        />

        <View style={styles.filterRow}>
          {FILTERS.map((f) => {
            const active = activeFilter === f.id;
            return (
              <Pressable
                key={f.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setActiveFilter(f.id)}
                style={[styles.filterPill, active ? styles.filterPillActive : null]}
              >
                <Text style={[styles.filterLabel, active ? styles.filterLabelActive : null]}>
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {state.kind === 'loading' ? (
          <StateView
            kind="loading"
            title="جارٍ مسح الرادار"
            message="يتم قياس المسافة بين موقعك الحالي والآثار المختومة القريبة."
          />
        ) : state.kind === 'permission_denied' ? (
          <StateView
            kind="permission_denied"
            title="إذن الموقع مطلوب"
            message="نحتاج إذن الموقع الجغرافي فقط لحساب المسافة وفتح الآثار التي تقف عندها."
            actionLabel="إعادة المحاولة"
            onAction={() => void reload()}
          />
        ) : state.kind === 'offline_empty' ? (
          <StateView
            kind="offline"
            title="لا توجد بيانات محفوظة دون اتصال"
            message="اتصل بالإنترنت أولًا لتحميل الآثار المختومة القريبة منك."
            actionLabel="إعادة المحاولة"
            onAction={() => setIsOfflineSimulated(false)}
          />
        ) : state.kind === 'error' ? (
          <StateView
            kind="error"
            title="تعذّر تحميل الرادار"
            message={state.message}
            actionLabel="حاول مرة أخرى"
            onAction={() => void reload()}
          />
        ) : filteredItems.length === 0 ? (
          <StateView
            kind={state.items.length === 0 ? 'empty' : 'filtered_empty'}
            title={state.items.length === 0 ? 'لا توجد آثار هنا بعد' : 'لا توجد نتائج مطابقة'}
            message={
              state.items.length === 0
                ? 'كن أول من يختم أثرًا حيًا في هذه النقطة من تبويب «ختم حي».'
                : 'جرّب مسح نص البحث أو اختيار تصنيف آخر.'
            }
            actionLabel={state.items.length === 0 ? 'ختم أول أثر' : 'مسح التصفية'}
            onAction={state.items.length === 0 ? () => router.push('/seal') : clearFilters}
          />
        ) : (
          <FlatList
            data={filteredItems}
            keyExtractor={(item) => item.trace.id}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void handleRefresh()}
                tintColor={tokens.colors.accent}
              />
            }
            ListHeaderComponent={
              <RadarMapView items={filteredItems} onSelectTrace={openTrace} />
            }
            ListFooterComponent={
              <Pressable
                accessibilityRole="button"
                onPress={handleSimulateWalk}
                style={styles.walkHint}
              >
                <Navigation size={15} color={tokens.colors.accent} />
                <Text style={styles.walkHintText}>
                  معاينة: تحرّك 40 م نحو «سر المقهى» ({userLocation.lat.toFixed(4)},{' '}
                  {userLocation.lng.toFixed(4)})
                </Text>
              </Pressable>
            }
            renderItem={({ item }) => <TraceCard item={item} onPress={openTrace} />}
          />
        )}
      </View>

      <SettingsModal
        visible={settingsOpen}
        pendingOutboxCount={pendingOutboxCount}
        onClose={() => setSettingsOpen(false)}
        onSynced={() => void reload()}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: tokens.colors.background,
  },
  container: {
    flex: 1,
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.md,
    gap: tokens.spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.md,
  },
  headerText: {
    flex: 1,
    gap: tokens.spacing.xs,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  brand: {
    ...tokens.typography.display,
    color: tokens.colors.textPrimary,
    textAlign: 'right',
  },
  subtitle: {
    ...tokens.typography.caption,
    color: tokens.colors.textSecondary,
    textAlign: 'right',
  },
  iconAction: {
    width: tokens.touchTargetMin,
    height: tokens.touchTargetMin,
    borderRadius: tokens.radius.md,
    borderWidth: 1,
    borderColor: tokens.colors.border,
    backgroundColor: tokens.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    padding: tokens.spacing.md,
    borderRadius: tokens.radius.md,
    borderWidth: 1,
    borderColor: tokens.colors.warning,
    backgroundColor: tokens.colors.warningSubtle,
  },
  offlineText: {
    ...tokens.typography.caption,
    color: tokens.colors.warning,
    flex: 1,
    textAlign: 'right',
  },
  searchInput: {
    minHeight: tokens.controlHeight,
    borderRadius: tokens.radius.md,
    borderWidth: 1,
    borderColor: tokens.colors.border,
    backgroundColor: tokens.colors.surface,
    paddingHorizontal: tokens.spacing.lg,
    color: tokens.colors.textPrimary,
    fontSize: 15,
    textAlign: 'right',
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  filterPill: {
    minHeight: tokens.touchTargetMin,
    paddingHorizontal: tokens.spacing.md,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
    borderColor: tokens.colors.border,
    backgroundColor: tokens.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillActive: {
    borderColor: tokens.colors.accent,
    backgroundColor: tokens.colors.accentSubtle,
  },
  filterLabel: {
    ...tokens.typography.caption,
    color: tokens.colors.textSecondary,
  },
  filterLabelActive: {
    color: tokens.colors.accent,
    fontWeight: '700',
  },
  listContent: {
    gap: tokens.spacing.md,
    paddingBottom: tokens.spacing.xxl,
  },
  walkHint: {
    minHeight: tokens.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.sm,
    borderRadius: tokens.radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: tokens.colors.borderStrong,
    paddingHorizontal: tokens.spacing.md,
    marginTop: tokens.spacing.xs,
  },
  walkHintText: {
    ...tokens.typography.caption,
    color: tokens.colors.accent,
  },
});
